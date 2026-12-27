import type {Track} from 'livekit-client';

export type CameraBackground = 'none' | 'blur' | 'studio' | {image: string};

export async function processCameraBackground(source: MediaStreamTrack, background: Exclude<CameraBackground, 'none'>) {
  const {BackgroundProcessor, supportsBackgroundProcessors} = await import('@livekit/track-processors');
  if (!supportsBackgroundProcessors()) throw new Error('Camera effects are unavailable in this browser.');

  const element = document.createElement('video');
  element.muted = true;
  element.playsInline = true;
  element.srcObject = new MediaStream([source]);
  const processor = BackgroundProcessor({mode: 'background-blur', blurRadius: 16, maxFps: 24});

  async function apply(effect: CameraBackground) {
    if (effect === 'none') {
      await processor.switchTo({mode:'disabled'});
      return;
    }
    let imagePath = typeof effect === 'object' ? effect.image : undefined;
    if (effect === 'studio') {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const context = canvas.getContext('2d')!;
      const gradient = context.createLinearGradient(0, 0, 640, 360);
      gradient.addColorStop(0, '#718196');
      gradient.addColorStop(1, '#29323f');
      context.fillStyle = gradient;
      context.fillRect(0, 0, canvas.width, canvas.height);
      imagePath = canvas.toDataURL();
    }

    if (imagePath) {
      await processor.switchTo({mode:'virtual-background',imagePath});
    } else {
      await processor.switchTo({mode:'background-blur',blurRadius:16});
    }
  }

  const dispose = () => {
    processor.processedTrack?.stop();
    element.srcObject = null;
    void processor.destroy().catch(() => {});
  };

  try {
    await processor.init({kind: source.kind as Track.Kind.Video, track: source, element});
    if (background !== 'blur') await apply(background);
    const track = processor.processedTrack;
    if (!track || track.readyState !== 'live') throw new Error('No processed camera track.');
    return {track, dispose, apply};
  } catch (error) {
    dispose();
    throw error;
  }
}
