// Approved macOS termination adapter. Core/shared UI still decides saved/protected.
// Own the proxy class; do not add methods to, replace, or patch a framework class.
use super::{close_all_windows, QuitRequest, SharedWindows};
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObject, NSObjectProtocol, ProtocolObject, Sel};
use objc2::{define_class, msg_send, DefinedClass, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSApplication, NSApplicationDelegate, NSApplicationTerminateReply};
use std::cell::RefCell;
use tauri::AppHandle;

struct DelegateState {
    previous: Retained<ProtocolObject<dyn NSApplicationDelegate>>,
    app: AppHandle,
    windows: SharedWindows,
}
define_class!(
    // NSObject has no extra subclass invariants. All delegate calls are on main.
    #[unsafe(super = NSObject)]
    #[thread_kind = MainThreadOnly]
    #[name = "ClutterTerminationDelegate"]
    #[ivars = DelegateState]
    struct TerminationDelegate;

    unsafe impl NSObjectProtocol for TerminationDelegate {
        #[unsafe(method(respondsToSelector:))]
        fn responds_to_selector(&self, selector: Sel) -> bool {
            // Preserve optional callbacks supported by Tauri/Tao's retained delegate.
            unsafe {
                let own: bool = msg_send![super(self), respondsToSelector: selector];
                own || msg_send![&*self.ivars().previous, respondsToSelector: selector]
            }
        }
    }
    impl TerminationDelegate {
        #[unsafe(method(forwardingTargetForSelector:))]
        fn forwarding_target(&self, _selector: Sel) -> *mut AnyObject {
            // +0 return: previous is retained for this proxy's whole lifetime.
            Retained::as_ptr(&self.ivars().previous).cast_mut().cast()
        }
    }
    unsafe impl NSApplicationDelegate for TerminationDelegate {
        #[unsafe(method(applicationShouldTerminate:))]
        fn should_terminate(&self, _sender: &NSApplication) -> NSApplicationTerminateReply {
            let state = self.ivars();
            let request = state.windows.lock().unwrap().begin_quit(true);
            match request {
                QuitRequest::Ready => NSApplicationTerminateReply::TerminateNow,
                QuitRequest::Start => {
                    close_all_windows(&state.app);
                    NSApplicationTerminateReply::TerminateLater
                }
                QuitRequest::Waiting => NSApplicationTerminateReply::TerminateLater,
            }
        }
    }
);
thread_local! {
    // NSApplication's delegate is weak. Keep the proxy on main for app lifetime.
    static DELEGATE: RefCell<Option<Retained<TerminationDelegate>>> = const { RefCell::new(None) };
}
pub fn install(app: &AppHandle, windows: SharedWindows) -> Result<(), Box<dyn std::error::Error>> {
    let main = MainThreadMarker::new().ok_or("TERMINATION_ADAPTER_REQUIRES_MAIN_THREAD")?;
    let application = NSApplication::sharedApplication(main);
    let previous = application
        .delegate()
        .ok_or("FRAMEWORK_DELEGATE_REQUIRED")?;
    let allocated = TerminationDelegate::alloc(main).set_ivars(DelegateState {
        previous,
        app: app.clone(),
        windows,
    });
    // NSObject init has its standard signature and initializes our owned subclass.
    let delegate: Retained<TerminationDelegate> = unsafe { msg_send![super(allocated), init] };
    DELEGATE.with(|slot| -> Result<(), Box<dyn std::error::Error>> {
        if slot.borrow().is_some() {
            return Err("TERMINATION_ADAPTER_ALREADY_INSTALLED".into());
        }
        application.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
        *slot.borrow_mut() = Some(delegate);
        Ok(())
    })
}
pub fn reply(app: &AppHandle, allowed: bool) {
    let finish = move || {
        let main = MainThreadMarker::new().expect("TERMINATION_REPLY_REQUIRES_MAIN_THREAD");
        NSApplication::sharedApplication(main).replyToApplicationShouldTerminate(allowed);
    };
    if MainThreadMarker::new().is_some() {
        finish();
    } else if app.run_on_main_thread(finish).is_err() {
        // Fail closed; never substitute process exit for an unconfirmed OS reply.
        eprintln!("TERMINATION_REPLY_DISPATCH_FAILED");
    }
}
