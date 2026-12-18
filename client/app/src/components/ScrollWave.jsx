import { useEffect, useRef } from 'react';

// A quiet, full-viewport background texture shared by every signed-in screen.
export default function ScrollWave({ feature = false }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return undefined;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let width = 0;
    let height = 0;
    let pointerX = -1000;
    let pointerY = -1000;
    let scroll = window.scrollY;
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const bounds = feature ? canvas.getBoundingClientRect() : null;
      width = feature ? bounds.width : window.innerWidth;
      height = feature ? bounds.height : window.innerHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const move = (event) => { const bounds = feature ? canvas.getBoundingClientRect() : { left:0, top:0 }; pointerX = event.clientX - bounds.left; pointerY = event.clientY - bounds.top; };
    const leave = () => { pointerX = -1000; pointerY = -1000; };
    const onScroll = () => { scroll = window.scrollY; };
    const draw = (time) => {
      context.clearRect(0, 0, width, height);
      const theme = document.documentElement.dataset.theme;
      const dark = theme === 'dark';
      const rows = 25;
      const columns = Math.max(48, Math.floor(width / 11));
      for (let row = 0; row < rows; row += 1) {
        const depth = row / (rows - 1);
        const base = theme === 'tomato' ? (row % 4 === 0 ? [196, 59, 48] : [47, 118, 60]) : dark ? [229, 198, 163] : [128, 0, 32];
        for (let column = 0; column < columns; column += 1) {
          const across = column / (columns - 1);
          const x = across * width;
          const wave = Math.sin(across * 9 + time * .0005 + scroll * .003) * 24 + Math.cos(across * 4.2 - time * .00038) * 13;
          const y = height * (.28 + depth * .68) + wave * (0.34 + depth) + Math.sin(across * 16 + depth * 7 + time * .0007) * 4;
          const distance = Math.hypot(x - pointerX, y - pointerY);
          const influence = Math.max(0, 1 - distance / 145);
          const alpha = .12 + depth * .42 + influence * .2;
          const size = .75 + depth * .8 + influence * .85;
          context.fillStyle = `rgba(${base.join(',')},${alpha})`;
          context.beginPath();
          context.arc(x, y - influence * 18, size, 0, Math.PI * 2);
          context.fill();
        }
      }
      if (!reducedMotion) frame = requestAnimationFrame(draw);
    };
    resize();
    window.addEventListener('resize', resize, { passive:true });
    window.addEventListener('pointermove', move, { passive:true });
    window.addEventListener('pointerleave', leave);
    window.addEventListener('scroll', onScroll, { passive:true });
    if (reducedMotion) draw(0);
    else frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerleave', leave);
      window.removeEventListener('scroll', onScroll);
    };
  }, [feature]);
  const canvas = <canvas ref={canvasRef} className={feature ? 'app-wave-background app-wave-feature__canvas' : 'app-wave-background'} aria-hidden="true" />;
  if (!feature) return canvas;
  return <section className="dashboard-wave-feature" aria-label="Restaurant operations">
    <div className="dashboard-wave-feature__copy"><span className="eyebrow">A calmer way to run service</span><h2>Good service has its own rhythm.</h2></div>
    {canvas}<span className="dashboard-wave-feature__caption">ASTRAEON <i aria-hidden="true" /> RESTAURANT OPERATIONS</span>
  </section>;
}
