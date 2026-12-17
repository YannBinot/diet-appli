import { useEffect, useRef, useState } from 'react';

interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorLike { detect(src: CanvasImageSource): Promise<DetectedBarcode[]> }
interface BarcodeDetectorCtor {
  new (opts?: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

async function nativeDetector(): Promise<BarcodeDetectorLike | null> {
  const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    const supported = (await Ctor.getSupportedFormats?.()) ?? FORMATS;
    const formats = FORMATS.filter((f) => supported.includes(f));
    if (!formats.length) return null;
    return new Ctor({ formats });
  } catch {
    return null;
  }
}

const isValidCode = (s: string) => /^\d{8,14}$/.test(s);

/** Scanner de code-barres : BarcodeDetector natif si dispo, sinon @zxing/browser. */
export function Scanner({ onDetected, onCancel }: { onDetected: (code: string) => void; onCancel: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [engine, setEngine] = useState<string>('');
  const [manual, setManual] = useState('');
  const doneRef = useRef(false);
  const cbRef = useRef(onDetected);
  cbRef.current = onDetected;

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let raf = 0;
    let zxingStop: (() => void) | null = null;

    const found = (code: string) => {
      if (doneRef.current || !isValidCode(code)) return;
      doneRef.current = true;
      navigator.vibrate?.(80);
      cbRef.current(code);
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("La caméra n'est pas accessible (HTTPS requis). Saisissez le code à la main.");
        return;
      }
      const video = videoRef.current!;
      const detector = await nativeDetector();
      try {
        if (detector) {
          setEngine('natif');
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
          if (stopped) return;
          video.srcObject = stream;
          await video.play();
          let last = 0;
          const loop = async (t: number) => {
            if (stopped || doneRef.current) return;
            if (t - last > 150 && video.readyState >= 2) {
              last = t;
              try {
                const codes = await detector.detect(video);
                if (codes[0]) found(codes[0].rawValue);
              } catch {
                /* image non prête */
              }
            }
            raf = requestAnimationFrame(loop);
          };
          raf = requestAnimationFrame(loop);
        } else {
          setEngine('ZXing');
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          const reader = new BrowserMultiFormatReader();
          const controls = await reader.decodeFromConstraints(
            { video: { facingMode: { ideal: 'environment' } }, audio: false },
            video,
            (result) => {
              if (result) found(result.getText());
            },
          );
          zxingStop = () => controls.stop();
          if (stopped) zxingStop();
        }
      } catch (e) {
        const name = (e as DOMException)?.name;
        setError(
          name === 'NotAllowedError'
            ? "Accès à la caméra refusé. Autorisez-le dans les réglages du navigateur, ou saisissez le code."
            : "Impossible d'ouvrir la caméra. Saisissez le code-barres à la main.",
        );
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      zxingStop?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div>
      {error ? (
        <div className="alert warn"><span className="msg">{error}</span></div>
      ) : (
        <div className="scanner">
          <video ref={videoRef} playsInline muted />
          <div className="frame" />
        </div>
      )}
      <p className="small muted center">Visez le code-barres du produit{engine ? ` · détecteur ${engine}` : ''}</p>
      <form
        className="search-row"
        onSubmit={(e) => {
          e.preventDefault();
          const c = manual.replace(/\D/g, '');
          if (isValidCode(c)) {
            doneRef.current = true;
            onDetected(c);
          }
        }}
      >
        <input className="input" inputMode="numeric" placeholder="Ou tapez le code (EAN)" value={manual} onChange={(e) => setManual(e.target.value)} />
        <button className="btn" type="submit">OK</button>
      </form>
      <button className="btn ghost block" style={{ marginTop: 8 }} onClick={onCancel}>Fermer</button>
    </div>
  );
}
