// Native presentation of the sidebar's CSS motion. No product state or per-frame IPC.
use objc2::{class, define_class, msg_send, sel, DefinedClass, MainThreadMarker, MainThreadOnly};
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool, MessageReceiver, NSObject, NSObjectProtocol, Sel};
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
// An owned observer leaves the framework's delegate and view classes intact.
// NotificationCenter invokes selectors synchronously inside AppKit's tracking
// loop; a dispatched Tauri event may not run until the resize gesture ends.
define_class!(
    #[unsafe(super = NSObject)]
    #[thread_kind = MainThreadOnly]
    #[name = "ClutterTrafficLightsObserver"]
    #[ivars = String]
    struct LayoutObserver;

    unsafe impl NSObjectProtocol for LayoutObserver {}

    impl LayoutObserver {
        #[unsafe(method(layoutChanged:))]
        fn layout_changed(&self, notification: &AnyObject) {
            // The posted object is borrowed for this synchronous callback. Do
            // not dispatch through Tauri while AppKit is inside native layout.
            let native: *mut AnyObject = unsafe { msg_send![notification, object] };
            refresh_native(self.ivars(), native);
        }
    }
);
impl LayoutObserver {
    fn new(label: &str, native: *mut AnyObject) -> Option<Retained<Self>> {
        let main = MainThreadMarker::new()?;
        if native.is_null() { return None; }
        let allocated = Self::alloc(main).set_ivars(label.to_owned());
        let observer: Retained<Self> = unsafe { msg_send![super(allocated), init] };
        unsafe {
            let center: *mut AnyObject = msg_send![class!(NSNotificationCenter), defaultCenter];
            for name in [c"NSWindowDidResizeNotification", c"NSWindowDidEndLiveResizeNotification",
                c"NSWindowDidExitFullScreenNotification"] {
                let name: *mut AnyObject = msg_send![class!(NSString), stringWithUTF8String: name.as_ptr()];
                let _: () = msg_send![center, addObserver: &*observer, selector: sel!(layoutChanged:),
                    name: name, object: native];
            }
        }
        Some(observer)
    }

    fn unregister(&self) {
        unsafe {
            let center: *mut AnyObject = msg_send![class!(NSNotificationCenter), defaultCenter];
            let _: () = msg_send![center, removeObserver: self];
        }
    }
}

struct Chrome {
    spacing: Option<f64>,
    anchor_x: Option<f64>,
    observer: Retained<LayoutObserver>,
    plan: Plan,
}
thread_local! {
    // Main-thread presentation state and scoped observer, no retained NSViews,
    // polling, alternate delegate or second animation clock.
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

unsafe fn buttons(native: *mut AnyObject) -> Option<(*mut AnyObject, [*mut AnyObject; 3])> {
    if native.is_null() { return None; }
    // Public NSWindowStyleMaskFullScreen (AppKit NSWindow.h). Read AppKit
    // directly so notification callbacks cannot re-enter Tauri's dispatcher.
    const FULLSCREEN: usize = 1 << 14;
    let style: usize = msg_send![native, styleMask];
    if style & FULLSCREEN != 0 { return None; }
    let content: *mut AnyObject = msg_send![native, contentView];
    let close: *mut AnyObject = msg_send![native, standardWindowButton: 0usize];
    let minimize: *mut AnyObject = msg_send![native, standardWindowButton: 1usize];
    let zoom: *mut AnyObject = msg_send![native, standardWindowButton: 2usize];
    if content.is_null() || close.is_null() || minimize.is_null() || zoom.is_null() { return None; }
    Some((content, [close, minimize, zoom]))
}

unsafe fn apply(native: *mut AnyObject, chrome: &mut Chrome) {
    let Some((content, buttons)) = buttons(native) else { return; };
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
    // Remember a real in-window anchor rather than leaving hidden standard
    // controls at negative screen coordinates. System sharing chrome may use
    // those native frames even when the controls themselves are offscreen.
    if chrome.plan.x >= 0.0 {
        chrome.anchor_x = Some(chrome.plan.x);
    } else if chrome.anchor_x.is_none() {
        let frame: NSRect = msg_send![buttons[0], frame];
        let parent: *mut AnyObject = msg_send![buttons[0], superview];
        let point: NSPoint = msg_send![content, convertPoint: frame.origin, fromView: parent];
        chrome.anchor_x = Some(point.x.max(bounds.origin.x) - bounds.origin.x);
    }
    let last: NSRect = msg_send![buttons[2], frame];
    let hidden = settled_offscreen(&chrome.plan, remaining, spacing * 2.0 + last.size.width);
    let (x, y) = if hidden { (chrome.anchor_x.unwrap(), chrome.plan.y) } else { (x, y) };
    if hidden {
        // Hide before parking: a native layout reset must not expose controls
        // while the collapsed sidebar is inert.
        for button in buttons {
            let _: () = msg_send![button, setHidden: Bool::YES];
        }
    }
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
    let _: () = msg_send![context, setAllowsImplicitAnimation: Bool::NO];
    for (index, button) in buttons.iter().copied().enumerate() {
        let point = origin(button, index, x, y);
        let frame: NSRect = msg_send![button, frame];
        if remaining > 0.0 || frame.origin.x != point.x || frame.origin.y != point.y {
            // Staging is an immediate model-frame write, not an animator
            // request. Hidden parked buttons must reach this pose before show.
            let _: () = msg_send![button, setFrameOrigin: point];
        }
    }
    let _: () = msg_send![class!(NSAnimationContext), endGrouping];
    if !hidden {
        // Position the initial pose before unhiding, including a reversal from
        // the parked state, so revealing cannot flash at the old visible anchor.
        for button in buttons {
            let _: () = msg_send![button, setHidden: Bool::NO];
        }
    }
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

fn settled_offscreen(plan: &Plan, remaining: f64, width: f64) -> bool {
    remaining <= 0.0 && plan.x + width <= 0.0
}

pub fn present(window: &WebviewWindow, value: &Value) {
    if MainThreadMarker::new().is_none() { return; }
    let Some(plan) = Plan::parse(value) else { return; };
    let Ok(native) = window.ns_window() else { return; };
    let native = native as *mut AnyObject;
    WINDOWS.with(|windows| {
        let mut windows = windows.borrow_mut();
        if let Some(chrome) = windows.get(window.label()) {
            if plan.sequence <= chrome.plan.sequence { return; }
        }
        if let Some(chrome) = windows.get_mut(window.label()) {
            chrome.plan = plan;
            unsafe { apply(native, chrome); }
        } else if let Some(observer) = LayoutObserver::new(window.label(), native) {
            let mut chrome = Chrome { spacing: None, anchor_x: None, observer, plan };
            // Retain the latest plan even while native controls are unavailable
            // (startup/fullscreen); a later native layout event can apply it.
            unsafe { apply(native, &mut chrome); }
            windows.insert(window.label().to_owned(), chrome);
        }
    });
}

pub fn refresh(window: &WebviewWindow) {
    if MainThreadMarker::new().is_none() {
        let win = window.clone();
        let _ = window.run_on_main_thread(move || refresh(&win));
        return;
    }
    let Ok(native) = window.ns_window() else { return; };
    refresh_native(window.label(), native as *mut AnyObject);
}

fn refresh_native(label: &str, native: *mut AnyObject) {
    WINDOWS.with(|windows| {
        if let Some(chrome) = windows.borrow_mut().get_mut(label) {
            unsafe { apply(native, chrome); }
        }
    });
}

pub fn forget(window: &WebviewWindow) {
    if MainThreadMarker::new().is_none() {
        let win = window.clone();
        let _ = window.run_on_main_thread(move || forget(&win));
        return;
    }
    WINDOWS.with(|windows| {
        if let Some(chrome) = windows.borrow_mut().remove(window.label()) {
            chrome.observer.unregister();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_fully_offscreen_settled_controls_are_hidden() {
        let mut plan = Plan { sequence: 1, x: -264.0, y: 32.0,
            from_x: 16.0, from_y: 26.0, started_at: 1700000000000.0,
            duration: 0.12, curve: [0.45, 0.0, 0.15, 1.0] };
        assert!(settled_offscreen(&plan, 0.0, 52.0));
        assert!(!settled_offscreen(&plan, 0.05, 52.0), "exit keeps its slide until it settles");
        plan.x = -20.0;
        assert!(!settled_offscreen(&plan, 0.0, 52.0), "partially visible controls remain available");
        plan.x = 22.0;
        assert!(!settled_offscreen(&plan, 0.0, 52.0), "floating sidebar controls are visible");
        assert!(!settled_offscreen(&plan, 0.05, 52.0), "reveal unhides before animating");
        plan.x = 16.0;
        assert!(!settled_offscreen(&plan, 0.0, 52.0), "pinned controls are visible");
    }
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
