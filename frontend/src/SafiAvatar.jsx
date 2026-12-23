import { useEffect, useRef, useState } from 'react'

const base = import.meta.env.BASE_URL
const width = 394
const height = 360

// Ignore small holes in the chest and sleeve mask (under 512 pixels in this
// clip), but keep the larger opening between Safi's head and waving hand.
function applyMask(color, mask, queue) {
  let count = 0
  function visit(i) {
    if (mask[i] < 240) {
      mask[i] = 255 // Mark visited in red, keeping the grayscale value in green.
      queue[count++] = i
    }
  }

  const stride = width * 4
  for (let start = 0; start < mask.length; start += 4) {
    if (mask[start] >= 240) continue
    count = 0
    visit(start)
    for (let head = 0; head < count; head++) {
      const i = queue[head]
      if (i % stride !== 0) visit(i - 4)
      if ((i + 4) % stride !== 0) visit(i + 4)
      if (i >= stride) visit(i - stride)
      if (i + stride < mask.length) visit(i + stride)
    }
    if (count < 512) continue
    for (let j = 0; j < count; j++) {
      const i = queue[j]
      // Clamp compression noise while keeping partial alpha at the edges.
      color[i + 3] = (mask[i + 1] - 16) * (255 / 224)
    }
  }
}

function renderAvatar(video, canvas) {
  // Each frame stores the color image on the left and its grayscale mask on the right.
  const buffer = document.createElement('canvas')
  buffer.width = width * 2
  buffer.height = height
  const source = buffer.getContext('2d', { willReadFrequently: true })
  const output = canvas.getContext('2d')
  const queue = new Uint32Array(width * height)
  let frameId

  function drawFrame() {
    source.drawImage(video, 0, 0)
    const color = source.getImageData(0, 0, width, height)
    const mask = source.getImageData(width, 0, width, height)
    applyMask(color.data, mask.data, queue)
    output.putImageData(color, 0, 0)
  }

  if (!video.requestVideoFrameCallback) {
    function tick() {
      if (video.readyState >= video.HAVE_CURRENT_DATA) drawFrame()
      frameId = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frameId)
  }

  function onVideoFrame() {
    drawFrame()
    frameId = video.requestVideoFrameCallback(onVideoFrame)
  }
  frameId = video.requestVideoFrameCallback(onVideoFrame)
  return () => video.cancelVideoFrameCallback(frameId)
}

export default function SafiAvatar() {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const [showAnimation, setShowAnimation] = useState(false)

  useEffect(() => {
    if (showAnimation) return

    const video = videoRef.current
    const stopRendering = renderAvatar(video, canvasRef.current)
    let active = true

    async function startVideo() {
      window.dispatchEvent(new Event('safi-stop-speech'))
      try {
        await video.play()
      } catch {
        if (!active) return

        video.defaultMuted = true
        video.muted = true

        try {
          await video.play()
        } catch {
          if (active) setShowAnimation(true)
        }
      }
    }

    const timeout = window.setTimeout(() => {
      if (video.paused || video.currentTime === 0) {
        setShowAnimation(true)
      }
    }, 3500)

    startVideo()

    return () => {
      active = false
      stopRendering()
      window.clearTimeout(timeout)
      video.pause()
    }
  }, [showAnimation])

  if (showAnimation) {
    return (
      <img
        className="cyber-intro safi-video"
        src={base + 'safi-animated.webp'}
        alt="Safi, your robot guide"
        width={width}
        height={height}
      />
    )
  }

  return (
    <>
      <video
        ref={videoRef}
        className="safi-source"
        src={base + 'safi-avatar.mp4'}
        aria-hidden="true"
        loop
        playsInline
        preload="auto"
        disablePictureInPicture
        disableRemotePlayback
      />
      <canvas
        ref={canvasRef}
        className="cyber-intro safi-video"
        width={width}
        height={height}
        role="img"
        aria-label="Safi, your robot guide"
      />
    </>
  )
}