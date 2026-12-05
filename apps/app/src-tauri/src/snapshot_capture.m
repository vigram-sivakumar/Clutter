// Actual-app bridge, not the standalone diagnostic. All WebKit operations
// run asynchronously on AppKit's main thread. Never show, focus or activate.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#include <math.h>
#include <stdint.h>

typedef void (*SnapshotCompletion)(void *, const uint8_t *, size_t);

static double number(NSDictionary *state, NSString *key) {
    id value = state[key];
    return [value isKindOfClass:NSNumber.class] ? [value doubleValue] : NAN;
}

@interface ClutterSnapshotCapture : NSObject
@property(nonatomic, weak) WKWebView *view;
@property(nonatomic, copy) NSString *payload;
@property(nonatomic, assign) void *context;
@property(nonatomic, assign) SnapshotCompletion completion;
@property(nonatomic, assign) BOOL finished;
@property(nonatomic, copy) NSDictionary *previous;
- (void)start;
- (void)mount;
- (void)poll;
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
    if (![self hidden]) {
        // Fail closed if a platform regression violates the hidden contract.
        [self.view.window orderOut:nil];
        png = nil;
    }
    self.payload = nil;
    self.previous = nil;
    self.completion(self.context, png.bytes, png.length);
    self.context = NULL;
}

- (void)later:(void (^)(void))block {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 40 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
        if (!self.finished) block();
    });
}

- (void)call:(NSString *)body arguments:(NSDictionary *)arguments result:(void (^)(id))result {
    if (self.finished) return;
    WKWebView *view = self.view;
    if (!view || ![self hidden]) { [self finish:nil]; return; }
    [view callAsyncJavaScript:body arguments:arguments inFrame:nil
              inContentWorld:WKContentWorld.pageWorld completionHandler:^(id value, NSError *error) {
        if (self.finished) return;
        if (error || ![self hidden]) { [self finish:nil]; return; }
        result(value);
    }];
}

- (void)start {
    if (![NSThread isMainThread] || !self.payload || ![self hidden] ||
        [self.view.configuration.websiteDataStore isPersistent]) {
        [self finish:nil]; return;
    }
    // Exclude the internal window from the Window menu and cycling.
    self.view.window.excludedFromWindowsMenu = YES;
    self.view.window.collectionBehavior |= NSWindowCollectionBehaviorTransient | NSWindowCollectionBehaviorIgnoresCycle;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 15 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        [self finish:nil];
    });
    [self mount];
}

- (void)mount {
    [self call:@"if (!window.clutterSnapshot) return false; return window.clutterSnapshot.mount(JSON.parse(payload));"
      arguments:@{@"payload": self.payload ?: @""} result:^(id value) {
        if ([value isEqual:@YES]) {
            self.payload = nil;
            [self poll];
        } else if ([value isEqual:@NO]) {
            [self later:^{ [self mount]; }];
        } else {
            [self finish:nil];
        }
    }];
}

- (void)poll {
    [self call:@"return window.clutterSnapshot.state();" arguments:@{} result:^(id value) {
        if (value == nil || value == NSNull.null) {
            self.previous = nil;
            [self later:^{ [self poll]; }];
            return;
        }
        if (![value isKindOfClass:NSDictionary.class]) { [self finish:nil]; return; }
        NSDictionary *state = value;
        if (!self.previous || ![state isEqualToDictionary:self.previous]) {
            self.previous = state;
            [self later:^{ [self poll]; }];
            return;
        }
        [self capture:state];
    }];
}

- (void)capture:(NSDictionary *)state {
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
    [view takeSnapshotWithConfiguration:config completionHandler:^(NSImage *image, NSError *error) {
        if (self.finished) return;
        if (error || !image || ![self hidden]) { [self finish:nil]; return; }
        NSData *tiff = image.TIFFRepresentation;
        NSBitmapImageRep *bitmap = tiff ? [NSBitmapImageRep imageRepWithData:tiff] : nil;
        if (!bitmap || bitmap.pixelsWide != 720 || bitmap.pixelsHigh < 1 || bitmap.pixelsHigh > 901
            || fabs((double)bitmap.pixelsHigh - 720.0 * h / w) > 2.0) {
            [self finish:nil]; return;
        }
        NSData *png = [bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
        if (!png || png.length > 8 * 1024 * 1024) { [self finish:nil]; return; }
        // Reject changes occurring between readiness and the native capture.
        [self call:@"return window.clutterSnapshot.state();" arguments:@{} result:^(id after) {
            if (![state isEqual:after]) {
                self.previous = nil;
                [self later:^{ [self poll]; }];
                return;
            }
            // Only deliver the PNG once the shared editor and job data have
            // been cleared, making the next serial capture safe to start.
            [self call:@"return window.clutterSnapshot.clear();" arguments:@{} result:^(id cleared) {
                [self finish:[cleared isEqual:@YES] ? png : nil];
            }];
        }];
    }];
}
@end

void clutter_snapshot_capture(void *pointer, const uint8_t *payload, size_t length,
                              void *context, SnapshotCompletion completion) {
    if (![NSThread isMainThread] || !pointer) {
        completion(context, NULL, 0);
        return;
    }
    ClutterSnapshotCapture *capture = [ClutterSnapshotCapture new];
    capture.view = (__bridge WKWebView *)pointer;
    capture.payload = [[NSString alloc] initWithBytes:payload length:length encoding:NSUTF8StringEncoding];
    capture.context = context;
    capture.completion = completion;
    [capture start];
}
