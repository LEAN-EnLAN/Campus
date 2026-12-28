// What puts a frame together: the graphics card, or without one the processor, which takes longer
// and leaves the glass still.
import CoreGraphics
import CoreVideo
import Foundation
import Metal
import MetalPerformanceShaders

let SRGB = CGColorSpace(name: CGColorSpace.sRGB)!

func rgb(_ hex: Int, _ alpha: Double = 1) -> CGColor {
  CGColor(
    srgbRed: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255,
    blue: Double(hex & 255) / 255, alpha: alpha)
}

/// Blue first, as the card and the film want it.
private func pixels(_ width: Int, _ height: Int, _ data: UnsafeMutableRawPointer? = nil, row: Int = 0) -> CGContext? {
  CGContext(
    data: data, width: width, height: height, bitsPerComponent: 8, bytesPerRow: row, space: SRGB,
    bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
}

func canvas(_ width: Double, _ height: Double, _ draw: (CGContext) -> Void) -> CGImage? {
  guard let ctx = pixels(max(1, Int(width.rounded(.up))), max(1, Int(height.rounded(.up)))) else { return nil }
  ctx.down()
  // Letters as they were drawn: smoothed for a screen they come out fatter.
  ctx.setShouldSmoothFonts(false)
  draw(ctx)
  return ctx.makeImage()
}

extension CGContext {
  /// From the top down, as it is read.
  fileprivate func down() {
    translateBy(x: 0, y: Double(height))
    scaleBy(x: 1, y: -1)
    interpolationQuality = .high
  }
  /// An image the right way up in a canvas that goes down.
  func put(_ image: CGImage, in rect: CGRect, alpha: Double = 1) {
    guard alpha > 0.002 else { return }
    saveGState()
    setAlpha(alpha)
    translateBy(x: rect.minX, y: rect.maxY)
    scaleBy(x: 1, y: -1)
    draw(image, in: CGRect(origin: .zero, size: rect.size))
    restoreGState()
  }
}

/// An image that is in many frames: it goes to the card once, and leaves with whoever had it.
final class Picture {
  let size: CGSize
  private var make: () -> CGImage?
  private var texture: MTLTexture?

  init(_ image: CGImage) {
    (size, make) = (CGSize(width: image.width, height: image.height), { image })
  }
  /// Drawn when a frame has it for the first time. In whole pixels.
  init(_ size: CGSize, _ make: @escaping () -> CGImage?) {
    (self.size, self.make) = (size, make)
  }

  fileprivate func plain() -> CGImage? {
    let image = make()
    make = { image }
    return image
  }
  fileprivate func on(_ card: MTLDevice) -> MTLTexture? {
    if let texture { return texture }
    let shape = MTLTextureDescriptor.texture2DDescriptor(
      pixelFormat: .bgra8Unorm, width: Int(size.width), height: Int(size.height), mipmapped: false)
    guard let image = make(), let ctx = pixels(shape.width, shape.height), let made = card.makeTexture(descriptor: shape)
    else { return nil }
    ctx.draw(image, in: CGRect(origin: .zero, size: size))
    guard let data = ctx.data else { return nil }
    made.replace(
      region: MTLRegionMake2D(0, 0, shape.width, shape.height), mipmapLevel: 0, withBytes: data, bytesPerRow: ctx.bytesPerRow)
    // Once is enough: a photograph takes as much as a second of film.
    make = { nil }
    texture = made
    return made
  }
}

/// It comes out of nothing at `from`, and is whole at `to`: a place across the screen.
struct Fade: Equatable {
  let from: Double
  let to: Double
}

/// What a frame is made of, from the back to the front.
enum Layer {
  case picture(Picture, CGRect, alpha: Double, fade: Fade?)
  /// A plain shape: round at its corners, or a circle.
  case shape(CGRect, round: Double, CGColor)
  case glass(Glass, alpha: Double)
}

protocol Easel: AnyObject {
  /// Leaves the frame in `buffer`, or will: the answer waits for it, and says if it is there.
  func paint(_ layers: [Layer], on buffer: CVPixelBuffer) -> () -> Bool
}

/// The best this Mac has.
func easel() -> Easel { CardEasel() ?? PlainEasel() }

final class CardEasel: Easel {
  private let device: MTLDevice
  private let queue: MTLCommandQueue
  private let picture, shape, glass: MTLRenderPipelineState
  private let blur: MPSImageGaussianBlur
  private var cache: CVMetalTextureCache?
  /// The frame so far under a pane, as it is and out of focus: always the same two.
  private var under: (sharp: MTLTexture, soft: MTLTexture)?

  private static let source = """
    #include <metal_stdlib>
    using namespace metal;

    struct Quad { float4 rect, color; float2 screen, fade; float round, spare; };
    struct Spot { float4 place [[position]]; float2 at; };

    vertex Spot quadPlace(uint i [[vertex_id]], constant Quad &q [[buffer(0)]]) {
      float2 at = q.rect.xy + float2(i & 1, i >> 1) * q.rect.zw;
      float2 to = at / q.screen;
      return { float4(to.x * 2.0 - 1.0, 1.0 - to.y * 2.0, 0.0, 1.0), at };
    }

    // Four by four dots around each one: a photograph that grows slowly neither shakes nor blurs.
    static float4 dots(texture2d<float> image, sampler look, float2 at) {
      float2 mid = floor(at - 0.5) + 0.5, f = at - mid;
      float2 a = f * (-0.5 + f * (1.0 - 0.5 * f)), b = 1.0 + f * f * (-2.5 + 1.5 * f);
      float2 c = f * (0.5 + f * (2.0 - 1.5 * f)), d = f * f * (-0.5 + 0.5 * f);
      float2 both = b + c, one = mid - 1.0, two = mid + c / both, three = mid + 2.0;
      float4 sum = image.sample(look, float2(two.x, two.y)) * both.x * both.y;
      sum += image.sample(look, float2(two.x, one.y)) * both.x * a.y + image.sample(look, float2(two.x, three.y)) * both.x * d.y;
      sum += image.sample(look, float2(one.x, two.y)) * a.x * both.y + image.sample(look, float2(three.x, two.y)) * d.x * both.y;
      float weight = both.x * both.y + both.x * (a.y + d.y) + (a.x + d.x) * both.y;
      sum /= weight;
      sum.a = clamp(sum.a, 0.0, 1.0);
      return float4(clamp(sum.rgb, 0.0, sum.a), sum.a);
    }

    fragment float4 picture(Spot in [[stage_in]], constant Quad &q [[buffer(0)]], texture2d<float> image [[texture(0)]]) {
      constexpr sampler look(filter::linear, address::clamp_to_edge, coord::pixel);
      float2 size = float2(image.get_width(), image.get_height());
      float2 at = (in.at - q.rect.xy) / q.rect.zw * size;
      float seen = q.color.a;
      if (q.fade.x != q.fade.y) seen *= clamp((in.at.x - q.fade.x) / (q.fade.y - q.fade.x), 0.0, 1.0);
      return (all(size == q.rect.zw) ? image.sample(look, at) : dots(image, look, at)) * seen;
    }

    fragment float4 shape(Spot in [[stage_in]], constant Quad &q [[buffer(0)]]) {
      // The quad has one more dot at each side, for the edge.
      float2 extent = q.rect.zw / 2.0 - 1.0;
      float2 d = abs(in.at - q.rect.xy - q.rect.zw / 2.0) - extent + q.round;
      float out = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - q.round;
      return float4(q.color.rgb, 1.0) * q.color.a * clamp(0.5 - out, 0.0, 1.0);
    }

    """

  /// As the shaders read it.
  private struct Quad {
    var rect, color: SIMD4<Float>
    var screen, fade: SIMD2<Float>
    var round: Float
    var spare: Float = 0
  }

  init?() {
    // A Mac inside another one has a card that cannot do all of it.
    guard let device = MTLCreateSystemDefaultDevice(), MPSSupportsMTLDevice(device), let queue = device.makeCommandQueue()
    else { return nil }
    do {
      let library = try device.makeLibrary(source: Self.source + Glass.source, options: nil)
      let state = { (place: String, color: String, over: Bool) in
        let how = MTLRenderPipelineDescriptor()
        how.vertexFunction = library.makeFunction(name: place)
        how.fragmentFunction = library.makeFunction(name: color)
        let film = how.colorAttachments[0]!
        film.pixelFormat = .bgra8Unorm
        film.isBlendingEnabled = over
        (film.sourceRGBBlendFactor, film.sourceAlphaBlendFactor) = (.one, .one)
        (film.destinationRGBBlendFactor, film.destinationAlphaBlendFactor) = (.oneMinusSourceAlpha, .oneMinusSourceAlpha)
        return try device.makeRenderPipelineState(descriptor: how)
      }
      picture = try state("quadPlace", "picture", true)
      shape = try state("quadPlace", "shape", true)
      glass = try state("glassPlace", "glass", false)
    } catch {
      FileHandle.standardError.write(Data("glass: \(error)\n".utf8))
      return nil
    }
    (self.device, self.queue) = (device, queue)
    blur = MPSImageGaussianBlur(device: device, sigma: 15)
    blur.edgeMode = .clamp
    CVMetalTextureCacheCreate(nil, nil, device, nil, &cache)
    if cache == nil { return nil }
  }

  func paint(_ layers: [Layer], on buffer: CVPixelBuffer) -> () -> Bool {
    let (w, h) = (CVPixelBufferGetWidth(buffer), CVPixelBufferGetHeight(buffer))
    let usage = [kCVMetalTextureUsage: MTLTextureUsage([.renderTarget, .shaderRead]).rawValue] as CFDictionary
    var made: CVMetalTexture?
    CVMetalTextureCacheCreateTextureFromImage(nil, cache!, buffer, usage, .bgra8Unorm, w, h, 0, &made)
    guard let film = made.flatMap(CVMetalTextureGetTexture), let work = queue.makeCommandBuffer() else { return { false } }

    var brush: MTLRenderCommandEncoder?
    var begun = false
    let start = { () -> MTLRenderCommandEncoder? in
      if let brush { return brush }
      let pass = MTLRenderPassDescriptor()
      pass.colorAttachments[0].texture = film
      pass.colorAttachments[0].loadAction = begun ? .load : .clear
      pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 1)
      pass.colorAttachments[0].storeAction = .store
      begun = true
      brush = work.makeRenderCommandEncoder(descriptor: pass)
      return brush
    }
    let screen = SIMD2(Float(w), Float(h))
    let lay = { (state: MTLRenderPipelineState, rect: CGRect, color: SIMD4<Float>, round: Double, fade: Fade?, image: MTLTexture?) in
      guard let brush = start() else { return }
      var quad = Quad(
        rect: SIMD4(Float(rect.minX), Float(rect.minY), Float(rect.width), Float(rect.height)), color: color,
        screen: screen, fade: SIMD2(Float(fade?.from ?? 0), Float(fade?.to ?? 0)), round: Float(round))
      brush.setRenderPipelineState(state)
      brush.setVertexBytes(&quad, length: MemoryLayout<Quad>.stride, index: 0)
      brush.setFragmentBytes(&quad, length: MemoryLayout<Quad>.stride, index: 0)
      if let image { brush.setFragmentTexture(image, index: 0) }
      brush.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
    }

    for layer in layers {
      switch layer {
      case .picture(let image, let rect, let alpha, let fade):
        guard alpha > 0.002, let texture = image.on(device) else { continue }
        lay(picture, rect, SIMD4(0, 0, 0, Float(alpha)), 0, fade, texture)
      case .shape(let rect, let round, let color):
        guard color.alpha > 0.002, let c = color.components, c.count == 4 else { continue }
        lay(shape, rect.insetBy(dx: -1, dy: -1), SIMD4(Float(c[0]), Float(c[1]), Float(c[2]), Float(c[3])), round, nil, nil)
      case .glass(let pane, let alpha):
        guard alpha > 0.002, let region = pane.reach(w, h) else { continue }
        start()?.endEncoding()
        brush = nil
        guard let under = beneath(w, h), let copy = work.makeBlitCommandEncoder() else { return { false } }
        copy.copy(
          from: film, sourceSlice: 0, sourceLevel: 0, sourceOrigin: region.origin, sourceSize: region.size,
          to: under.sharp, destinationSlice: 0, destinationLevel: 0, destinationOrigin: region.origin)
        copy.endEncoding()
        blur.clipRect = region
        blur.offset = MPSOffset(x: region.origin.x, y: region.origin.y, z: 0)
        blur.encode(commandBuffer: work, sourceTexture: under.sharp, destinationTexture: under.soft)
        guard let brush = start() else { return { false } }
        var (now, wide) = (pane.pane(region, alpha: alpha), screen)
        brush.setRenderPipelineState(glass)
        brush.setVertexBytes(&now, length: MemoryLayout<Glass.Pane>.stride, index: 0)
        brush.setVertexBytes(&wide, length: MemoryLayout<SIMD2<Float>>.stride, index: 1)
        brush.setFragmentBytes(&now, length: MemoryLayout<Glass.Pane>.stride, index: 0)
        brush.setFragmentTexture(under.sharp, index: 0)
        brush.setFragmentTexture(under.soft, index: 1)
        brush.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
      }
    }
    start()?.endEncoding()
    work.commit()
    return {
      // The card writes on `made` until then.
      withExtendedLifetime(made) { work.waitUntilCompleted() }
      return work.status == .completed
    }
  }

  private func beneath(_ w: Int, _ h: Int) -> (sharp: MTLTexture, soft: MTLTexture)? {
    if let under, under.sharp.width == w, under.sharp.height == h { return under }
    let shape = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: w, height: h, mipmapped: false)
    shape.storageMode = .private
    shape.usage = [.shaderRead, .shaderWrite]
    guard let sharp = device.makeTexture(descriptor: shape), let soft = device.makeTexture(descriptor: shape) else { return nil }
    under = (sharp, soft)
    return under
  }
}

/// Without a card there is still something to read on: the shape of the glass, and its tint.
final class PlainEasel: Easel {
  func paint(_ layers: [Layer], on buffer: CVPixelBuffer) -> () -> Bool {
    CVPixelBufferLockBaseAddress(buffer, [])
    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
    guard
      let ctx = pixels(
        CVPixelBufferGetWidth(buffer), CVPixelBufferGetHeight(buffer), CVPixelBufferGetBaseAddress(buffer),
        row: CVPixelBufferGetBytesPerRow(buffer))
    else { return { false } }
    ctx.setFillColor(rgb(0))
    ctx.fill(CGRect(x: 0, y: 0, width: ctx.width, height: ctx.height))
    ctx.down()
    for layer in layers {
      ctx.saveGState()
      switch layer {
      case .picture(let picture, let rect, let alpha, let fade):
        guard let image = picture.plain() else { break }
        if let fade, let ramp = Self.ramp(fade, ctx.width) {
          ctx.clip(to: CGRect(x: 0, y: 0, width: ctx.width, height: ctx.height), mask: ramp)
        }
        ctx.put(image, in: rect, alpha: alpha)
      case .shape(let rect, let round, let color):
        ctx.setFillColor(color)
        ctx.fill(rect, round: round)
      case .glass(let glass, let alpha):
        ctx.setAlpha(alpha)
        ctx.setFillColor(rgb(0xFFFBF7, 0.55 * (1 - glass.smoked)))
        ctx.fill(glass.rect, round: glass.radius)
        ctx.setFillColor(rgb(0x0C0C0F, 0.62 * glass.smoked))
        ctx.fill(glass.rect, round: glass.radius)
      }
      ctx.restoreGState()
    }
    return { true }
  }

  private static func ramp(_ fade: Fade, _ width: Int) -> CGImage? {
    let grey = CGColorSpaceCreateDeviceGray()
    guard
      let ctx = CGContext(
        data: nil, width: width, height: 1, bitsPerComponent: 8, bytesPerRow: 0, space: grey,
        bitmapInfo: CGImageAlphaInfo.none.rawValue),
      let ramp = CGGradient(
        colorsSpace: grey, colors: [CGColor(gray: 0, alpha: 1), CGColor(gray: 1, alpha: 1)] as CFArray, locations: [0, 1])
    else { return nil }
    ctx.drawLinearGradient(
      ramp, start: CGPoint(x: fade.from, y: 0), end: CGPoint(x: fade.to, y: 0),
      options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
    return ctx.makeImage()
  }
}

extension CGContext {
  /// A corner is never rounder than half of its side: the system refuses to draw it.
  fileprivate func fill(_ rect: CGRect, round: Double) {
    let round = max(0, min(round, min(rect.width, rect.height) / 2))
    addPath(CGPath(roundedRect: rect, cornerWidth: round, cornerHeight: round, transform: nil))
    fillPath()
  }
}
