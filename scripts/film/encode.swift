import AVFoundation
import CoreGraphics
import ImageIO
// encode <dir> <out.mp4> <fps> <bitrate>. Pictures of one frame (f00012_0, _1…) are averaged: motion blur.
let a = CommandLine.arguments; let dir = a[1]; let fps = Int32(a[3])!; let rate = Int(a[4])!
var groups: [String: [String]] = [:]
for f in try! FileManager.default.contentsOfDirectory(atPath: dir) where f.hasSuffix(".jpg") || f.hasSuffix(".png") { groups[String(f.split(separator: "_")[0]), default: []].append(dir + "/" + f) }
let keys = groups.keys.sorted()
func load(_ p: String) -> CGImage { CGImageSourceCreateImageAtIndex(CGImageSourceCreateWithURL(URL(fileURLWithPath: p) as CFURL, nil)!, 0, nil)! }
let first = load(groups[keys[0]]![0]); let W = first.width, H = first.height
let out = URL(fileURLWithPath: a[2]); try? FileManager.default.removeItem(at: out)
let w = try! AVAssetWriter(outputURL: out, fileType: .mp4); w.shouldOptimizeForNetworkUse = true
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H,
  AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
  AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: rate, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel, AVVideoMaxKeyFrameIntervalKey: 120, AVVideoH264EntropyModeKey: AVVideoH264EntropyModeCABAC]])
input.expectsMediaDataInRealTime = false
let ad = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H])
w.add(input); w.startWriting(); w.startSession(atSourceTime: .zero)
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
let info = CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
for (i, k) in keys.enumerated() { autoreleasepool {
  while !input.isReadyForMoreMediaData { usleep(500) }
  var pb: CVPixelBuffer?; CVPixelBufferPoolCreatePixelBuffer(nil, ad.pixelBufferPool!, &pb); CVPixelBufferLockBaseAddress(pb!, [])
  let c = CGContext(data: CVPixelBufferGetBaseAddress(pb!), width: W, height: H, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(pb!), space: cs, bitmapInfo: info)!
  for (n, p) in groups[k]!.sorted().enumerated() { c.setAlpha(1 / CGFloat(n + 1)); c.draw(load(p), in: CGRect(x: 0, y: 0, width: W, height: H)) }
  CVPixelBufferUnlockBaseAddress(pb!, []); ad.append(pb!, withPresentationTime: CMTime(value: Int64(i), timescale: fps)) } }
input.markAsFinished(); let s = DispatchSemaphore(value: 0); w.finishWriting { s.signal() }; s.wait()
print(keys.count, "cuadros", W, H, w.status.rawValue, w.error as Any)
