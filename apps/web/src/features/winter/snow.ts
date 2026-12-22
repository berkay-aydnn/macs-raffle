/** Falling snow drawn with characters, like the winter theme of macsclub.com.tr. Decoration only. */
interface Layer {
  share: number;
  size: number;
  alpha: number;
  speed: number;
  sway: number;
  chars: string;
}
interface Flake {
  layer: Layer;
  char: string;
  x: number;
  y: number;
  phase: number;
}
interface Spark {
  char: string;
  color: string;
  size: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
}

const LAYERS: Layer[] = [
  { share: 0.45, size: 12, alpha: 0.35, speed: 16, sway: 6, chars: "..'+" },
  { share: 0.35, size: 17, alpha: 0.55, speed: 28, sway: 11, chars: '.+*' },
  { share: 0.2, size: 25, alpha: 0.8, speed: 44, sway: 17, chars: '**+' },
];
const COLORS = ['#f4f9ff', '#bae6fd', '#7dd3fc', '#fbbf24'];
const BURST = 150;
const GRAVITY = 420;

const random = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
const pick = <T>(items: ArrayLike<T>): T => items[Math.floor(random() * items.length)]!;

export function createSnow(canvas: HTMLCanvasElement, still: boolean) {
  const context = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let flakes: Flake[] = [];
  let sparks: Spark[] = [];
  let frame = 0;
  let last = 0;

  function resize(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    const oldWidth = width;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    context?.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (width !== oldWidth) {
      const total = Math.min(150, Math.round((width * height) / 11_000));
      flakes = LAYERS.flatMap((layer) =>
        Array.from({ length: Math.round(total * layer.share) }, () => ({
          layer,
          char: pick(layer.chars),
          x: random() * width,
          y: random() * height,
          phase: random() * Math.PI * 2,
        })),
      );
    }
    if (!frame) paint();
  }

  function paint(): void {
    if (!context) return;
    context.clearRect(0, 0, width, height);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#e0f2fe';
    for (const { layer, char, x, y, phase } of flakes) {
      // Dim in the middle, where the names are read.
      const edge = Math.min(1, Math.abs(x / width - 0.5) * 2.4);
      context.globalAlpha = layer.alpha * (0.22 + 0.78 * edge ** 2);
      context.font = `${layer.size}px 'JetBrains Mono', monospace`;
      context.fillText(char, x + Math.sin(phase) * layer.sway, y);
    }
    for (const spark of sparks) {
      context.globalAlpha = Math.max(0, 1 - spark.age / spark.life);
      context.fillStyle = spark.color;
      context.font = `700 ${spark.size}px 'JetBrains Mono', monospace`;
      context.fillText(spark.char, spark.x, spark.y);
    }
    context.globalAlpha = 1;
  }

  function step(now: number): void {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    for (const flake of flakes) {
      flake.y += flake.layer.speed * dt;
      flake.phase += dt;
      if (flake.y > height + 20) {
        flake.y = -20;
        flake.x = random() * width;
      }
    }
    for (const spark of sparks) {
      const drag = Math.exp(-1.6 * dt);
      spark.vx *= drag;
      spark.vy = spark.vy * drag + GRAVITY * dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.age += dt;
    }
    sparks = sparks.filter((spark) => spark.age < spark.life);
    paint();
    frame = requestAnimationFrame(step);
  }

  /** A snowball bursts in the middle when a winner appears. */
  function burst(): void {
    if (still) return;
    const reach = Math.min(1500, Math.max(500, width * 0.9));
    sparks = Array.from({ length: BURST }, () => {
      const angle = random() * Math.PI * 2;
      const speed = reach * (0.25 + random() * 0.75);
      return {
        char: pick('***+.'),
        color: pick(COLORS),
        size: 16 + random() * 26,
        x: width / 2,
        y: height * 0.45,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.7 - 160,
        age: 0,
        life: 1.6 + random() * 1.6,
      };
    });
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  if (!still) {
    last = performance.now();
    frame = requestAnimationFrame(step);
  }
  return {
    burst,
    stop(): void {
      cancelAnimationFrame(frame);
      observer.disconnect();
    },
  };
}
