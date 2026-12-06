// Actual-app bridge, not the standalone diagnostic. All WebKit operations
// run asynchronously on AppKit's main thread. Never show, focus or activate.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <ImageIO/ImageIO.h>
#include <unistd.h>
#include <errno.h>
#include <math.h>
#include <stdint.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// Diagnostic-only observations; installed by the debug Rust caller on
// AppKit's thread BEFORE a renderer is created. Never log source, URLs,
// titles, image bytes, paths, or JavaScript exception text.
static BOOL traceActive = NO;
static CFAbsoluteTime traceStart;
static pid_t traceFront;
static NSInteger traceKey, traceMain;
static NSUInteger traceActivation, traceKeyChanges, traceMainChanges, traceEvents;
static NSString *tracePhase;
static id traceWorkspaceObserver, traceKeyObserver, traceMainObserver, traceAppObserver;

static pid_t frontPid(void) {
    return NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
}

static void traceEvent(const char *kind, pid_t activated, NSInteger windowNumber) {
    if (!traceActive || ++traceEvents > 32) return;
    fprintf(stderr, "SNAPSHOT_TRACE focus_event kind=%s phase=%s elapsed_ms=%.2f front=%d activated=%d window=%ld\n",
        kind, tracePhase.UTF8String ?: "unknown", (CFAbsoluteTimeGetCurrent() - traceStart) * 1000,
        (int)frontPid(), (int)activated, (long)windowNumber);
}

void clutter_snapshot_trace_end(void) {
    if (!traceActive) return;
    NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
    if (traceWorkspaceObserver) [NSWorkspace.sharedWorkspace.notificationCenter removeObserver:traceWorkspaceObserver];
    if (traceKeyObserver) [center removeObserver:traceKeyObserver];
    if (traceMainObserver) [center removeObserver:traceMainObserver];
    if (traceAppObserver) [center removeObserver:traceAppObserver];
    fprintf(stderr, "SNAPSHOT_TRACE end elapsed_ms=%.2f front_before=%d front_after=%d key_same=%d main_same=%d activations=%lu key_events=%lu main_events=%lu\n",
            (CFAbsoluteTimeGetCurrent() - traceStart) * 1000, (int)traceFront, (int)frontPid(),
            traceKey == NSApp.keyWindow.windowNumber, traceMain == NSApp.mainWindow.windowNumber,
            (unsigned long)traceActivation, (unsigned long)traceKeyChanges, (unsigned long)traceMainChanges);
    traceWorkspaceObserver = nil; traceKeyObserver = nil; traceMainObserver = nil; traceAppObserver = nil;
    traceActive = NO;
    tracePhase = nil;
}

void clutter_snapshot_trace_begin(void) {
    if (traceActive) clutter_snapshot_trace_end();
    traceActive = YES;
    traceStart = CFAbsoluteTimeGetCurrent();
    traceFront = frontPid();
    traceKey = NSApp.keyWindow.windowNumber;
    traceMain = NSApp.mainWindow.windowNumber;
    traceActivation = 0; traceKeyChanges = 0; traceMainChanges = 0; traceEvents = 0;
    tracePhase = @"renderer-create-or-reuse";
    NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
    traceWorkspaceObserver = [NSWorkspace.sharedWorkspace.notificationCenter
        addObserverForName:NSWorkspaceDidActivateApplicationNotification object:nil queue:NSOperationQueue.mainQueue
        usingBlock:^(NSNotification *note) {
            traceActivation++;
            NSRunningApplication *application = note.userInfo[NSWorkspaceApplicationKey];
            traceEvent("workspace-activate", application.processIdentifier, 0);
        }];
    traceAppObserver = [center addObserverForName:NSApplicationDidBecomeActiveNotification object:NSApp
        queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) { (void)note; traceActivation++; traceEvent("app-active", NSProcessInfo.processInfo.processIdentifier, 0); }];
    traceKeyObserver = [center addObserverForName:NSWindowDidBecomeKeyNotification object:nil
        queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) { traceKeyChanges++; NSWindow *window = note.object; traceEvent("window-key", 0, window.windowNumber); }];
    traceMainObserver = [center addObserverForName:NSWindowDidBecomeMainNotification object:nil
        queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) { traceMainChanges++; NSWindow *window = note.object; traceEvent("window-main", 0, window.windowNumber); }];
    fprintf(stderr, "SNAPSHOT_TRACE begin front=%d process=%d\n", (int)traceFront, (int)NSProcessInfo.processInfo.processIdentifier);
}


typedef void (*SnapshotCompletion)(void *, const uint8_t *, size_t, bool);

static double number(NSDictionary *state, NSString *key) {
    id value = state[key];
    return [value isKindOfClass:NSNumber.class] ? [value doubleValue] : NAN;
}

// RGBA bytes from a bounded, normalized sRGB raster. Never reject a
// legitimate solid image unless the DOM positively expects visible text.
bool clutter_snapshot_has_pixels(const uint8_t *rgba, size_t pixels, bool expects_foreground) {
    if (!rgba || pixels == 0) return false;
    bool opaque_content = false, variation = false;
    for (size_t i = 0; i < pixels; i++) {
        const uint8_t *pixel = rgba + i * 4;
        if (pixel[3] != 0) opaque_content = true;
        if (i && memcmp(pixel, rgba, 4) != 0) variation = true;
        if (opaque_content && (!expects_foreground || variation)) return true;
    }
    return false;
}

static BOOL snapshot_pixels_valid(NSBitmapImageRep *bitmap, BOOL expectsForeground) {
    size_t width = (size_t)bitmap.pixelsWide, height = (size_t)bitmap.pixelsHigh;
    // Called only after the fixed 720 x <=901 geometry gate.
    CGImageRef image = bitmap.CGImage;
    if (!image) return NO;
    uint8_t *rgba = calloc(width * height, 4);
    if (!rgba) return NO;
    CGColorSpaceRef color = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef context = color ? CGBitmapContextCreate(rgba, width, height, 8, width * 4, color,
        kCGImageAlphaPremultipliedLast | kCGBitmapByteOrder32Big) : NULL;
    BOOL valid = NO;
    if (context) {
        CGContextDrawImage(context, CGRectMake(0, 0, width, height), image);
        valid = clutter_snapshot_has_pixels(rgba, width * height, expectsForeground);
        CGContextRelease(context);
    }
    if (color) CGColorSpaceRelease(color);
    free(rgba);
    return valid;
}

@interface ClutterSnapshotCapture : NSObject
@property(nonatomic, weak) WKWebView *view;
@property(nonatomic, copy) NSString *payload;
@property(nonatomic, assign) void *context;
@property(nonatomic, assign) SnapshotCompletion completion;
@property(nonatomic, assign) BOOL finished;
@property(nonatomic, assign) BOOL reusable;
@property(nonatomic, assign) BOOL jsInFlight;
@property(nonatomic, assign) BOOL readinessExpired;
@property(nonatomic, assign) BOOL clearingFailure;
@property(nonatomic, copy) NSDictionary *previous;
@property(nonatomic, copy) NSString *stage;
@property(nonatomic, copy) NSString *readinessReason;
@property(nonatomic, assign) NSUInteger readinessPolls;
@property(nonatomic, assign) NSUInteger readinessRequests;
@property(nonatomic, assign) NSUInteger readinessTransitions;
- (void)start;
- (void)mount;
- (void)poll;
- (void)recordReadiness:(NSString *)reason;
- (void)clearFailedJob;
- (void)capture:(NSDictionary *)state;
@end

@implementation ClutterSnapshotCapture
- (BOOL)hidden {
    NSWindow *window = self.view.window;
    return window && !window.isVisible && !window.isKeyWindow && !window.isMainWindow;
}

- (void)finish:(NSData *)png {
    if (self.finished) return;
    self.finished = YES;
    if (![self hidden] || self.view.configuration.websiteDataStore.isPersistent) {
        // Fail closed if a platform regression violates the hidden contract.
        [self.view.window orderOut:nil];
        png = nil;
        self.reusable = NO;
    }
    if (traceActive) {
        NSWindow *window = self.view.window;
        fprintf(stderr, "SNAPSHOT_TRACE capture ok=%d stage=%s bytes=%lu visible=%d key=%d main=%d persistent=%d window_present=%d reusable=%d\n",
            png != nil, self.stage.UTF8String ?: "unknown", (unsigned long)png.length,
            window.isVisible, window.isKeyWindow, window.isMainWindow,
            self.view.configuration.websiteDataStore.isPersistent, window != nil, self.reusable);
    }
    if (traceActive && self.readinessRequests) {
        fprintf(stderr, "SNAPSHOT_TRACE readiness_summary reason=%s requests=%lu observations=%lu transitions=%lu\n",
            self.readinessReason.UTF8String ?: "no-observation", (unsigned long)self.readinessRequests,
            (unsigned long)self.readinessPolls, (unsigned long)self.readinessTransitions);
    }
    self.payload = nil;
    self.previous = nil;
    if (traceActive) tracePhase = @"capture-settled-or-discard";
    self.completion(self.context, png.bytes, png.length, self.reusable);
    self.context = NULL;
}

- (void)later:(void (^)(void))block {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 40 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
        if (!self.finished && !self.clearingFailure && !self.readinessExpired) block();
    });
}

- (void)call:(NSString *)body arguments:(NSDictionary *)arguments result:(void (^)(id))result {
    if (self.finished) return;
    WKWebView *view = self.view;
    if (!view || ![self hidden]) { [self finish:nil]; return; }
    self.jsInFlight = YES;
    [view callAsyncJavaScript:body arguments:arguments inFrame:nil
              inContentWorld:WKContentWorld.pageWorld completionHandler:^(id value, NSError *error) {
        if (self.finished) return;
        self.jsInFlight = NO;
        if (error || ![self hidden]) { [self finish:nil]; return; }
        if (self.readinessExpired && !self.clearingFailure) {
            [self clearFailedJob]; return;
        }
        result(value);
    }];
}

- (void)start {
    self.stage = @"isolation"; if (traceActive) tracePhase = self.stage;
    if (![NSThread isMainThread] || !self.payload || ![self hidden] ||
        [self.view.configuration.websiteDataStore isPersistent]) {
        [self finish:nil]; return;
    }
    // Exclude the internal window from the Window menu and cycling.
    self.view.window.excludedFromWindowsMenu = YES;
    self.view.window.collectionBehavior |= NSWindowCollectionBehaviorTransient | NSWindowCollectionBehaviorIgnoresCycle;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 15 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        if (self.finished) return;
        if (![self.stage isEqualToString:@"readiness"] || self.clearingFailure) {
            [self finish:nil]; return;
        }
        // Deadline still prohibits capture. Give a completed readiness
        // call a bounded opportunity to prove safe job cleanup instead
        // of destroying an otherwise healthy renderer on every retry.
        self.readinessExpired = YES;
        if (!self.jsInFlight) [self clearFailedJob];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            [self finish:nil];
        });
    });
    self.stage = @"mount"; if (traceActive) tracePhase = self.stage;
    [self mount];
}

- (void)mount {
    [self call:@"if (!window.clutterSnapshot) return false; return window.clutterSnapshot.mount(JSON.parse(payload));"
      arguments:@{@"payload": self.payload ?: @""} result:^(id value) {
        if ([value isEqual:@YES]) {
            self.payload = nil;
            self.stage = @"readiness"; if (traceActive) tracePhase = self.stage;
            [self poll];
        } else if ([value isEqual:@NO]) {
            [self later:^{ [self mount]; }];
        } else {
            [self finish:nil];
        }
    }];
}

- (void)recordReadiness:(NSString *)reason {
    self.readinessPolls++;
    if ([self.readinessReason isEqualToString:reason]) return;
    self.readinessReason = reason;
    self.readinessTransitions++;
    if (traceActive && self.readinessTransitions <= 16) {
        fprintf(stderr, "SNAPSHOT_TRACE readiness reason=%s poll=%lu elapsed_ms=%.2f\n",
            reason.UTF8String, (unsigned long)self.readinessPolls,
            (CFAbsoluteTimeGetCurrent() - traceStart) * 1000);
    }
}

- (void)clearFailedJob {
    if (self.finished || self.clearingFailure || self.jsInFlight) return;
    self.clearingFailure = YES;
    self.stage = @"failure-clear"; if (traceActive) tracePhase = self.stage;
    [self call:@"return window.clutterSnapshot.clearAfterFailure();" arguments:@{} result:^(id cleared) {
        self.reusable = [cleared isEqual:@YES];
        [self finish:nil];
    }];
}

- (void)poll {
    self.readinessRequests++;
    if (traceActive && self.readinessRequests == 1)
        fprintf(stderr, "SNAPSHOT_TRACE readiness_request elapsed_ms=%.2f\n", (CFAbsoluteTimeGetCurrent() - traceStart) * 1000);
    [self call:@"return window.clutterSnapshot.state();" arguments:@{} result:^(id value) {
        if (![value isKindOfClass:NSDictionary.class]) {
            [self recordReadiness:@"invalid-response"];
            [self finish:nil]; return;
        }
        NSDictionary *state = value;
        id status = state[@"status"];
        if ([status isEqual:@"pending"] || [status isEqual:@"failed"]) {
            // Log only fixed protocol labels, never arbitrary JS values.
            id reason = state[@"reason"];
            NSArray *allowed = @[@"layout-no-root", @"layout-no-view", @"layout-parse-budget",
                @"resolver-incomplete", @"font-promise", @"font-status", @"media-failed",
                @"media-pending", @"geometry", @"image-probe", @"image-decode", @"pdf-document",
                @"pdf-paint", @"thumbnail", @"other-image", @"image-failed", @"pdf-failed"];
            [self recordReadiness:[allowed containsObject:reason ?: NSNull.null] ? reason : @"unknown"];
            self.previous = nil;
            if ([status isEqual:@"failed"]) { [self clearFailedJob]; return; }
            [self later:^{ [self poll]; }];
            return;
        }
        if (![status isEqual:@"ready"]) {
            [self recordReadiness:@"invalid-response"];
            [self finish:nil]; return;
        }
        if (!self.previous || ![state isEqualToDictionary:self.previous]) {
            [self recordReadiness:!self.previous ? @"first-observation" :
                ([state[@"revision"] isEqual:self.previous[@"revision"]] ? @"geometry-unstable" : @"revision-unstable")];
            self.previous = state;
            [self later:^{ [self poll]; }];
            return;
        }
        [self recordReadiness:@"stable"];
        [self capture:state];
    }];
}

- (void)capture:(NSDictionary *)state {
    self.stage = @"geometry"; if (traceActive) tracePhase = self.stage;
    WKWebView *view = self.view;
    double x = number(state, @"x"), y = number(state, @"y");
    double w = number(state, @"width"), h = number(state, @"height");
    double vw = number(state, @"viewportWidth"), vh = number(state, @"viewportHeight");
    double dpr = number(state, @"dpr");
    if (!view || ![self hidden] || !isfinite(x) || !isfinite(y) || !isfinite(w) || !isfinite(h)
        || !isfinite(vw) || !isfinite(vh) || !isfinite(dpr)
        || x < 0 || y < 0 || w <= 0 || h <= 0 || vw <= 0 || vh <= 0 || dpr <= 0 || dpr > 4
        || h / w > 1.252 || x + w > vw || y + h > vh) {
        [self finish:nil]; return;
    }
    NSRect bounds = view.bounds;
    double sx = bounds.size.width / vw, sy = bounds.size.height / vh;
    CGRect rect = CGRectMake(bounds.origin.x + x*sx,
        bounds.origin.y + (view.isFlipped ? y*sy : bounds.size.height - (y+h)*sy), w*sx, h*sy);
    if (CGRectIsEmpty(rect) || !CGRectContainsRect(bounds, rect)) { [self finish:nil]; return; }
    WKSnapshotConfiguration *config = [WKSnapshotConfiguration new];
    config.rect = rect;
    config.snapshotWidth = @(720.0 / dpr);
    config.afterScreenUpdates = YES;
    self.stage = @"raster"; if (traceActive) tracePhase = self.stage;
    [view takeSnapshotWithConfiguration:config completionHandler:^(NSImage *image, NSError *error) {
        if (self.finished) return;
        if (error || !image || ![self hidden]) { [self finish:nil]; return; }
        NSData *tiff = image.TIFFRepresentation;
        NSBitmapImageRep *bitmap = tiff ? [NSBitmapImageRep imageRepWithData:tiff] : nil;
        if (!bitmap || bitmap.pixelsWide != 720 || bitmap.pixelsHigh < 1 || bitmap.pixelsHigh > 901
            || fabs((double)bitmap.pixelsHigh - 720.0 * h / w) > 2.0) {
            [self finish:nil]; return;
        }
        if (traceActive) fprintf(stderr, "SNAPSHOT_TRACE raster width=%ld height=%ld dpr=%.2f layout_width=%.2f layout_height=%.2f\n", (long)bitmap.pixelsWide, (long)bitmap.pixelsHigh, dpr, w, h);
        self.stage = @"pixel-proof"; if (traceActive) tracePhase = self.stage;
        if (![state[@"expectsForeground"] isKindOfClass:NSNumber.class] ||
            !snapshot_pixels_valid(bitmap, [state[@"expectsForeground"] boolValue])) {
            [self finish:nil]; return;
        }
        self.stage = @"encode"; if (traceActive) tracePhase = self.stage;
        NSData *png = [bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
        if (!png || png.length > 8 * 1024 * 1024) { [self finish:nil]; return; }
        // Reject changes occurring between readiness and the native capture.
        self.stage = @"recheck"; if (traceActive) tracePhase = self.stage;
        [self call:@"return window.clutterSnapshot.state();" arguments:@{} result:^(id after) {
            if (![state isEqual:after]) {
                [self recordReadiness:@"post-raster-change"];
                self.previous = nil;
                self.stage = @"readiness"; if (traceActive) tracePhase = self.stage;
                [self later:^{ [self poll]; }];
                return;
            }
            // Only deliver the PNG once the shared editor and job data have
            // been cleared, making the next serial capture safe to start.
            self.stage = @"clear"; if (traceActive) tracePhase = self.stage;
            [self call:@"return window.clutterSnapshot.clear();" arguments:@{} result:^(id cleared) {
                self.reusable = [cleared isEqual:@YES];
                [self finish:self.reusable ? png : nil];
            }];
        }];
    }];
}
@end

void clutter_snapshot_capture(void *pointer, const uint8_t *payload, size_t length,
                              void *context, SnapshotCompletion completion) {
    if (![NSThread isMainThread] || !pointer) {
        completion(context, NULL, 0, false);
        return;
    }
    ClutterSnapshotCapture *capture = [ClutterSnapshotCapture new];
    capture.view = (__bridge WKWebView *)pointer;
    capture.payload = [[NSString alloc] initWithBytes:payload length:length encoding:NSUTF8StringEncoding];
    capture.context = context;
    capture.completion = completion;
    [capture start];
}

// Raster media derivative. Runs on the existing serial native staging
// worker, never on AppKit's thread. The source is an already frozen unlinked
// file, not a caller-selected URL. ImageIO may allocate codec working memory;
// only the decoded derivative dimensions and transported PNG are bounded.
typedef struct { int fd; uint64_t length; } SnapshotImageInput;
typedef void (*SnapshotImageCompletion)(void *, const uint8_t *, size_t);

static size_t snapshot_image_read(void *info, void *buffer, off_t position, size_t count) {
    SnapshotImageInput *input = info;
    if (position < 0 || (uint64_t)position >= input->length) return 0;
    uint64_t remaining = input->length - (uint64_t)position;
    if ((uint64_t)count > remaining) count = (size_t)remaining;
    size_t done = 0;
    while (done < count) {
        size_t step = MIN(count - done, (size_t)(256 * 1024));
        ssize_t read = pread(input->fd, (uint8_t *)buffer + done, step, position + (off_t)done);
        if (read < 0 && errno == EINTR) continue;
        if (read <= 0) break;
        done += (size_t)read;
    }
    return done;
}

static BOOL supported_snapshot_image(CFStringRef type) {
    return type && (CFEqual(type, CFSTR("public.png")) ||
        CFEqual(type, CFSTR("public.jpeg")) ||
        CFEqual(type, CFSTR("com.compuserve.gif")) ||
        CFEqual(type, CFSTR("org.webmproject.webp")) ||
        CFEqual(type, CFSTR("public.webp")));
}

void clutter_snapshot_image_derivative(int fd, uint64_t length, void *context,
                                       SnapshotImageCompletion completion) {
    @autoreleasepool {
        if (fd < 0 || length == 0 || length > INT64_MAX) {
            completion(context, NULL, 0);
            return;
        }
        SnapshotImageInput input = { fd, length };
        CGDataProviderDirectCallbacks callbacks = { 0, NULL, NULL, snapshot_image_read, NULL };
        CGDataProviderRef provider = CGDataProviderCreateDirect(&input, (off_t)length, &callbacks);
        CGImageSourceRef source = provider ? CGImageSourceCreateWithDataProvider(provider,
            (__bridge CFDictionaryRef)@{ (__bridge NSString *)kCGImageSourceShouldCache: @NO }) : NULL;
        CGImageRef image = NULL;
        if (source && supported_snapshot_image(CGImageSourceGetType(source))) {
            // Fixed, non-animated preview; preserve orientation, alpha and
            // the full image aspect rather than pre-crop the editor's pixels.
            image = CGImageSourceCreateThumbnailAtIndex(source, 0,
                (__bridge CFDictionaryRef)@{
                    (__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways: @YES,
                    (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform: @YES,
                    (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize: @1800,
                    (__bridge NSString *)kCGImageSourceShouldCacheImmediately: @YES
                });
        }
        NSMutableData *png = [NSMutableData data];
        BOOL ok = NO;
        if (image && CGImageGetWidth(image) > 0 && CGImageGetWidth(image) <= 1800 &&
            CGImageGetHeight(image) > 0 && CGImageGetHeight(image) <= 1800) {
            CGImageDestinationRef destination = CGImageDestinationCreateWithData(
                (__bridge CFMutableDataRef)png, CFSTR("public.png"), 1, NULL);
            if (destination) {
                CGImageDestinationAddImage(destination, image, NULL);
                ok = CGImageDestinationFinalize(destination) && png.length > 0 &&
                    png.length <= 16 * 1024 * 1024;
                CFRelease(destination);
            }
        }
        if (image) CGImageRelease(image);
        if (source) CFRelease(source);
        if (provider) CGDataProviderRelease(provider);
        completion(context, ok ? png.bytes : NULL, ok ? png.length : 0);
    }
}

// Private vector streaming on the existing hidden renderer. Wry's ordinary
// custom scheme responder buffers the whole response. WKURLSchemeHandler
// instead hands WebKit one chunk at a time. No SVG DOM injection, file URL,
// network server, JS Blob assembly or global scheme registration.
extern void *clutter_snapshot_vector_open(const uint8_t *, size_t, uint64_t *);
extern bool clutter_snapshot_vector_read(const void *, uint64_t, uint8_t *, size_t);
extern void clutter_snapshot_vector_close(void *);

@interface ClutterVectorTransfer : NSObject
@property(nonatomic, strong) id<WKURLSchemeTask> task;
@property(nonatomic, assign) void *reader;
@property(nonatomic, assign) uint64_t size;
@property(nonatomic, assign) uint64_t offset;
@property(nonatomic, assign) BOOL stopped;
@end

@implementation ClutterVectorTransfer
- (void)dealloc {
    if (_reader) clutter_snapshot_vector_close(_reader);
}
@end

@interface ClutterVectorScheme : NSObject <WKURLSchemeHandler>
@property(nonatomic, strong) NSMutableArray<ClutterVectorTransfer *> *pending;
@property(nonatomic, strong) ClutterVectorTransfer *active;
- (void)pump;
- (void)readNext:(ClutterVectorTransfer *)transfer;
@end

@implementation ClutterVectorScheme
- (instancetype)init {
    if ((self = [super init])) _pending = [NSMutableArray new];
    return self;
}

- (NSError *)failure {
    return [NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorCannotLoadFromNetwork userInfo:nil];
}

- (void)webView:(WKWebView *)view startURLSchemeTask:(id<WKURLSchemeTask>)task {
    // Each handler is installed only on one dedicated, nonpersistent
    // configuration. Fail closed if a future caller violates isolation.
    NSWindow *window = view.window;
    NSURLRequest *request = task.request;
    if (!window || window.isVisible || window.isKeyWindow || window.isMainWindow ||
        view.configuration.websiteDataStore.isPersistent ||
        ![request.HTTPMethod isEqualToString:@"GET"] || request.HTTPBody || request.HTTPBodyStream ||
        self.pending.count >= 4096) {
        [task didFailWithError:[self failure]];
        return;
    }
    ClutterVectorTransfer *transfer = [ClutterVectorTransfer new];
    transfer.task = task;
    [self.pending addObject:transfer];
    [self pump];
}

- (void)webView:(WKWebView *)view stopURLSchemeTask:(id<WKURLSchemeTask>)task {
    (void)view;
    // All task callbacks/queue changes occur on the main thread. A read
    // already in flight retains its transfer; stop never frees its handle.
    if (self.active.task == task) {
        self.active.stopped = YES;
        return;
    }
    NSUInteger index = [self.pending indexOfObjectPassingTest:^BOOL(
        ClutterVectorTransfer *item, NSUInteger idx, BOOL *stop) {
        (void)idx; (void)stop;
        return item.task == task;
    }];
    if (index != NSNotFound) [self.pending removeObjectAtIndex:index];
}

- (void)complete:(ClutterVectorTransfer *)transfer success:(BOOL)success {
    if (self.active != transfer) return;
    if (!transfer.stopped) {
        if (success) [transfer.task didFinish];
        else [transfer.task didFailWithError:[self failure]];
    }
    self.active = nil;
    // Avoid recursive admission if many queued tasks are stale.
    dispatch_async(dispatch_get_main_queue(), ^{ [self pump]; });
}

- (void)pump {
    if (self.active || self.pending.count == 0) return;
    ClutterVectorTransfer *transfer = self.pending.firstObject;
    [self.pending removeObjectAtIndex:0];
    self.active = transfer;
    NSURL *url = transfer.task.request.URL;
    NSData *address = [url.absoluteString dataUsingEncoding:NSUTF8StringEncoding];
    uint64_t size = 0;
    transfer.reader = clutter_snapshot_vector_open(address.bytes, address.length, &size);
    transfer.size = size;
    if (!transfer.reader || size == 0) {
        [self complete:transfer success:NO];
        return;
    }
    // WebKit handles the bytes in image mode through the original <img>.
    // The additional response CSP forbids active documents and external
    // resources even if a future use were to leave image mode.
    NSHTTPURLResponse *response = [[NSHTTPURLResponse alloc]
        initWithURL:url statusCode:200 HTTPVersion:@"HTTP/1.1" headerFields:@{
            @"Content-Type": @"image/svg+xml",
            @"Content-Length": [NSString stringWithFormat:@"%llu", (unsigned long long)size],
            @"Cache-Control": @"no-store",
            @"X-Content-Type-Options": @"nosniff",
            @"Content-Security-Policy": @"sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"
        }];
    if (!response) { [self complete:transfer success:NO]; return; }
    [transfer.task didReceiveResponse:response];
    [self readNext:transfer];
}

- (void)readNext:(ClutterVectorTransfer *)transfer {
    if (transfer.stopped || transfer.offset >= transfer.size) {
        [self complete:transfer success:!transfer.stopped];
        return;
    }
    uint64_t offset = transfer.offset;
    NSUInteger count = (NSUInteger)MIN(transfer.size - offset, (uint64_t)(256 * 1024));
    // One transfer and one read in flight; schedule the next only after
    // handing the previous chunk to WebKit. Never block AppKit on disk I/O.
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
        @autoreleasepool {
            NSMutableData *chunk = [NSMutableData dataWithLength:count];
            BOOL ok = clutter_snapshot_vector_read(transfer.reader, offset, chunk.mutableBytes, count);
            dispatch_async(dispatch_get_main_queue(), ^{
                if (!ok || transfer.stopped) {
                    [self complete:transfer success:NO];
                    return;
                }
                [transfer.task didReceiveData:chunk];
                transfer.offset += count;
                [self readNext:transfer];
            });
        }
    });
}
@end

// The caller transfers this retained configuration to objc2::Retained.
// Wry uses the supplied store rather than creating another, so the
// nonpersistent store is explicit. Never reuse main's configuration.
void *clutter_snapshot_renderer_configuration(void) {
    if (![NSThread isMainThread]) return NULL;
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    [config setURLSchemeHandler:[ClutterVectorScheme new] forURLScheme:@"clutter-snapshot-vector"];
    return (__bridge_retained void *)config;
}
