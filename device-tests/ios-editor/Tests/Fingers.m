// XCTest's own pinch works only round the middle of an element, which the keyboard covers. This goes through the calls it
// makes underneath, as WebDriverAgent does
#import "Fingers.h"
#import <UIKit/UIKit.h>
@protocol Path
- (id)initForTouchAtPoint:(CGPoint)p offset:(double)t;
- (void)moveToPoint:(CGPoint)p atOffset:(double)t;
- (void)liftUpAtOffset:(double)t;
@end
@protocol Record
- (id)initWithName:(NSString *)n interfaceOrientation:(UIInterfaceOrientation)o;
- (void)addPointerEventPath:(id)p;
- (BOOL)synthesizeWithError:(NSError **)e;
@end
NSString *spread(CGPoint at, double from, double to, double seconds) {
  Class P = NSClassFromString(@"XCPointerEventPath"), R = NSClassFromString(@"XCSynthesizedEventRecord");
  if (!P || !R) return @"no touch classes";
  id<Record> record = [(id<Record>)[R alloc] initWithName:@"pinch" interfaceOrientation:UIInterfaceOrientationPortrait];
  for (int side = -1; side <= 1; side += 2) {
    id<Path> path = [(id<Path>)[P alloc] initForTouchAtPoint:CGPointMake(at.x + side * from / 2, at.y) offset:0];
    for (int i = 1; i <= 30; i++) [path moveToPoint:CGPointMake(at.x + side * (from + (to - from) * i / 30) / 2, at.y) atOffset:0.05 + seconds * i / 30];
    [path liftUpAtOffset:seconds + 0.25];
    [record addPointerEventPath:path];
  }
  NSError *e = nil;
  return [record synthesizeWithError:&e] ? @"" : (e.description ?: @"the pinch failed");
}
