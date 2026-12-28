// Native presentation of the sidebar's CSS motion. No product state or per-frame IPC.
use objc2::{class, msg_send, MainThreadMarker};
use objc2::runtime::{AnyObject, Bool, MessageReceiver, Sel};
use objc2_foundation::{NSPoint, NSRect};
use serde_json::Value;
use std::{cell::RefCell, collections::HashMap, time::{SystemTime, UNIX_EPOCH}};
use tauri::WebviewWindow;

#[derive(Clone, Debug)]
struct Plan {
    sequence: u64,
    x: f64, y: f64,
    from_x: f64, from_y: f64,
    started_at: f64,
    duration: f64,
    curve: [f64; 4],
}
impl Plan {
    fn parse(value: &Value) -> Option<Self> {
        let coordinate = |key| value[key].as_f64().filter(|v| v.is_finite() && v.abs() <= 10000.0);
        let sequence = value["sequence"].as_u64().filter(|v| *v > 0 && *v <= 9_007_199_254_740_991)?;
        let points = value["curve"].as_array()?;
        if points.len() != 4 { return None; }
        let mut curve = [0.0; 4];
        for (index, point) in points.iter().enumerate() {
            curve[index] = point.as_f64().filter(|v| v.is_finite() && (0.0..=1.0).contains(v))?;
        }
        Some(Self { sequence, x: coordinate("x")?, y: coordinate("y")?,
            from_x: coordinate("fromX")?, from_y: coordinate("fromY")?,
            started_at: value["startedAt"].as_f64().filter(|v| v.is_finite() && *v > 0.0 && *v <= 8.64e15)?,
            duration: value["duration"].as_f64().filter(|v| v.is_finite() && (0.0..=1.0).contains(v))?, curve })
    }
}
struct Chrome { spacing: Option<f64>, plan: Plan }
thread_local! {
    // Scalar geometry only; no retained windows/views, polling or second animation clock.
    static WINDOWS: RefCell<HashMap<String, Chrome>> = RefCell::new(HashMap::new());
}

// Subdivide the declared CSS cubic at elapsed time. AppKit still performs all
// interpolation; restarting the original full curve would change its velocity.
fn remaining_curve(curve: [f64; 4], elapsed: f64) -> (f64, [f64; 4]) {
    let blend = |a: (f64, f64), b: (f64, f64), t: f64| (a.0 + (b.0-a.0)*t, a.1 + (b.1-a.1)*t);
    let split = |t| {
        let a = blend((0.0, 0.0), (curve[0], curve[1]), t);
        let b = blend((curve[0], curve[1]), (curve[2], curve[3]), t);
        let c = blend((curve[2], curve[3]), (1.0, 1.0), t);
        let d = blend(a, b, t);
        let e = blend(b, c, t);
        (blend(d, e, t), e, c)
    };
    let elapsed = elapsed.clamp(0.0, 1.0);
    if elapsed == 0.0 { return (0.0, curve); }
    if elapsed == 1.0 { return (1.0, curve); }
    let (mut low, mut high) = (0.0, 1.0);
    for _ in 0..48 {
        let mid = (low + high) / 2.0;
        if split(mid).0.0 < elapsed { low = mid; } else { high = mid; }
    }
    let (point, first, second) = split((low + high) / 2.0);
    if 1.0 - point.1 <= f64::EPSILON { return (1.0, curve); }
    (point.1, [
        ((first.0-point.0)/(1.0-point.0)).clamp(0.0, 1.0),
        ((first.1-point.1)/(1.0-point.1)).clamp(0.0, 1.0),
        ((second.0-point.0)/(1.0-point.0)).clamp(0.0, 1.0),
        ((second.1-point.1)/(1.0-point.1)).clamp(0.0, 1.0),
    ])
}

unsafe fn buttons(window: &WebviewWindow) -> Option<(*mut AnyObject, [*mut AnyObject; 3])> {
    if window.is_fullscreen().unwrap_or(false) { return None; }
    let native = window.ns_window().ok()? as *mut AnyObject;
    if native.is_null() { return None; }
    let content: *mut AnyObject = msg_send![native, contentView];
    let close: *mut AnyObject = msg_send![native, standardWindowButton: 0usize];
    let minimize: *mut AnyObject = msg_send![native, standardWindowButton: 1usize];
    let zoom: *mut AnyObject = msg_send![native, standardWindowButton: 2usize];
    if content.is_null() || close.is_null() || minimize.is_null() || zoom.is_null() { return None; }
    Some((content, [close, minimize, zoom]))
}

unsafe fn apply(window: &WebviewWindow, chrome: &mut Chrome) {
    let Some((content, buttons)) = buttons(window) else { return; };
    let spacing = match chrome.spacing {
        Some(spacing) => spacing,
        None => {
            let first: NSRect = msg_send![buttons[0], frame];
            let second: NSRect = msg_send![buttons[1], frame];
            let spacing = second.origin.x - first.origin.x;
            if !spacing.is_finite() || spacing <= 0.0 { return; }
            chrome.spacing = Some(spacing);
            spacing
        },
    };
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs_f64();
    let elapsed = (now - chrome.plan.started_at / 1000.0).max(0.0);
    let remaining = (chrome.plan.duration - elapsed).max(0.0);
    let (progress, curve) = if remaining > 0.0 {
        remaining_curve(chrome.plan.curve, elapsed / chrome.plan.duration)
    } else { (1.0, chrome.plan.curve) };
    let x = chrome.plan.from_x + (chrome.plan.x - chrome.plan.from_x) * progress;
    let y = chrome.plan.from_y + (chrome.plan.y - chrome.plan.from_y) * progress;
    let bounds: NSRect = msg_send![content, bounds];
    let flipped: Bool = msg_send![content, isFlipped];
    let origin = |button: *mut AnyObject, index: usize, x: f64, y: f64| {
        let frame: NSRect = msg_send![button, frame];
        let parent: *mut AnyObject = msg_send![button, superview];
        let centre = NSPoint::new(bounds.origin.x + x + index as f64 * spacing + frame.size.width / 2.0,
            bounds.origin.y + if flipped.as_bool() { y } else { bounds.size.height - y });
        let point: NSPoint = msg_send![parent, convertPoint: centre, fromView: content];
        NSPoint::new(point.x - frame.size.width / 2.0, point.y - frame.size.height / 2.0)
    };
    // Synchronise to the current CSS phase before retargeting; never use the
    // NSView model's previous end position as an interrupted animation's start.
    let _: () = msg_send![class!(NSAnimationContext), beginGrouping];
    let context: *mut AnyObject = msg_send![class!(NSAnimationContext), currentContext];
    let _: () = msg_send![context, setDuration: 0.0f64];
    for (index, button) in buttons.iter().copied().enumerate() {
        let point = origin(button, index, x, y);
        let frame: NSRect = msg_send![button, frame];
        if remaining > 0.0 || frame.origin.x != point.x || frame.origin.y != point.y {
            let animator: *mut AnyObject = msg_send![button, animator];
            let _: () = msg_send![animator, setFrameOrigin: point];
        }
    }
    let _: () = msg_send![class!(NSAnimationContext), endGrouping];
    if remaining <= 0.0 || progress >= 1.0 { return; }
    let _: () = msg_send![class!(NSAnimationContext), beginGrouping];
    let context: *mut AnyObject = msg_send![class!(NSAnimationContext), currentContext];
    let _: () = msg_send![context, setDuration: remaining];
    let timing: *mut AnyObject = class!(CAMediaTimingFunction).send_message(
        Sel::register(c"functionWithControlPoints::::"),
        (curve[0] as f32, curve[1] as f32, curve[2] as f32, curve[3] as f32),
    );
    let _: () = msg_send![context, setTimingFunction: timing];
    for (index, button) in buttons.iter().copied().enumerate() {
        let animator: *mut AnyObject = msg_send![button, animator];
        let _: () = msg_send![animator, setFrameOrigin: origin(button, index, chrome.plan.x, chrome.plan.y)];
    }
    let _: () = msg_send![class!(NSAnimationContext), endGrouping];
}

pub fn present(window: &WebviewWindow, value: &Value) {
    if MainThreadMarker::new().is_none() { return; }
    let Some(plan) = Plan::parse(value) else { return; };
    WINDOWS.with(|windows| {
        let mut windows = windows.borrow_mut();
        if let Some(chrome) = windows.get(window.label()) {
            if plan.sequence <= chrome.plan.sequence { return; }
        }
        let spacing = windows.get(window.label()).and_then(|chrome| chrome.spacing);
        let mut chrome = Chrome { spacing, plan };
        // Retain the latest plan even while native controls are unavailable
        // (startup/fullscreen); a later native layout event can apply it.
        unsafe { apply(window, &mut chrome); }
        windows.insert(window.label().to_owned(), chrome);
    });
}

pub fn refresh(window: &WebviewWindow) {
    if MainThreadMarker::new().is_none() {
        let win = window.clone();
        let _ = window.run_on_main_thread(move || refresh(&win));
        return;
    }
    WINDOWS.with(|windows| {
        if let Some(chrome) = windows.borrow_mut().get_mut(window.label()) {
            unsafe { apply(window, chrome); }
        }
    });
}

pub fn forget(window: &WebviewWindow) {
    if MainThreadMarker::new().is_none() {
        let win = window.clone();
        let _ = window.run_on_main_thread(move || forget(&win));
        return;
    }
    WINDOWS.with(|windows| { windows.borrow_mut().remove(window.label()); });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn clipped_curve_keeps_endpoints_and_linear_velocity() {
        let linear = [0.0, 0.0, 1.0, 1.0];
        assert_eq!(remaining_curve(linear, 0.0), (0.0, linear));
        assert_eq!(remaining_curve(linear, 1.0), (1.0, linear));
        let (value, curve) = remaining_curve(linear, 0.4);
        assert!((value - 0.4).abs() < 1e-12);
        assert!((curve[0] - curve[1]).abs() < 1e-12);
        assert!((curve[2] - curve[3]).abs() < 1e-12);
    }
    #[test]
    fn shortened_css_motion_keeps_its_remaining_easing() {
        let original = [0.45, 0.0, 0.15, 1.0];
        let (a, rest) = remaining_curve(original, 0.3);
        let (b, _) = remaining_curve(rest, 0.5);
        let (expected, _) = remaining_curve(original, 0.65);
        assert!((a + (1.0-a)*b - expected).abs() < 1e-12);
    }
    #[test]
    fn malformed_or_unbounded_plans_are_rejected() {
        let value = serde_json::json!({ "sequence": 1, "x": 16, "y": 26,
            "fromX": -264, "fromY": 32, "startedAt": 1700000000000.0,
            "duration": 0.12, "curve": [0.45, 0.0, 0.15, 1.0] });
        assert!(Plan::parse(&value).is_some());
        for (key, bad) in [("sequence", serde_json::json!(0)), ("fromX", serde_json::json!(10001)),
            ("startedAt", serde_json::json!(-1)), ("duration", serde_json::json!(2))] {
            let mut changed = value.clone(); changed[key] = bad;
            assert!(Plan::parse(&changed).is_none());
        }
    }
}
