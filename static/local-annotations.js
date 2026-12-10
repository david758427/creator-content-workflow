(() => {
  const get = (name) => document.getElementById(`annotation-${name}`);
  const toggle = get('toggle');
  const tools = get('tools');
  const layer = get('layer');
  const box = get('box');
  const target = get('target');
  const note = get('note');
  const copy = get('copy');
  const status = get('status');
  let start = null;
  let selection = '';

  function draw(x, y, width, height) {
    Object.assign(box.style, {
      left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`,
    });
    box.hidden = false;
  }

  function setMode(active) {
    start = null;
    toggle.setAttribute('aria-pressed', String(active));
    toggle.textContent = active ? '退出本地批注' : '本地批注';
    layer.hidden = !active;
    tools.hidden = !active;
    box.hidden = true;
  }

  function dragBounds(event) {
    return [
      Math.min(start.x, event.clientX),
      Math.min(start.y, event.clientY),
      Math.abs(start.x - event.clientX),
      Math.abs(start.y - event.clientY),
    ];
  }

  function elementAt(x, y) {
    return document.elementsFromPoint(x, y).find((element) => element !== layer);
  }

  function describe(element) {
    const label = element.labels?.[0]?.textContent || element.getAttribute('aria-label');
    const text = label || (element.matches('input, textarea, select') ? '' : element.textContent);
    const shortText = text?.trim().replace(/\s+/g, ' ').slice(0, 80);
    return [element.localName + (element.id ? `#${element.id}` : ''), shortText].filter(Boolean).join(' ');
  }

  toggle.addEventListener('click', () => setMode(layer.hidden));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !layer.hidden) setMode(false);
  });

  layer.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || start) return;
    start = { x: event.clientX, y: event.clientY, id: event.pointerId };
    layer.setPointerCapture(event.pointerId);
  });

  layer.addEventListener('pointermove', (event) => {
    if (start?.id === event.pointerId) {
      draw(...dragBounds(event));
    } else if (!selection) {
      const element = elementAt(event.clientX, event.clientY);
      if (element) {
        const rect = element.getBoundingClientRect();
        draw(rect.x, rect.y, rect.width, rect.height);
      }
    }
  });

  layer.addEventListener('pointerup', (event) => {
    if (start?.id !== event.pointerId) return;
    const [x, y, width, height] = dragBounds(event);
    start = null;
    const element = elementAt(event.clientX, event.clientY);
    if (Math.max(width, height) >= 5) {
      draw(x, y, width, height);
      selection = `框选 x=${Math.round(x + scrollX)}，y=${Math.round(y + scrollY)}，宽=${width}，高=${height}（视口宽 ${innerWidth}）`;
    } else if (element) {
      const rect = element.getBoundingClientRect();
      draw(rect.x, rect.y, rect.width, rect.height);
      selection = `点选 ${describe(element)}（页面坐标 ${Math.round(event.pageX)}, ${Math.round(event.pageY)}）`;
    }
    target.textContent = selection;
    copy.disabled = !selection;
    status.textContent = '';
    if (selection) note.focus({ preventScroll: true });
  });

  function cancelDrag(event) {
    if (start?.id !== event.pointerId) return;
    start = null;
    box.hidden = true;
  }

  layer.addEventListener('pointercancel', cancelDrag);
  layer.addEventListener('lostpointercapture', cancelDrag);
  window.addEventListener('scroll', () => { box.hidden = true; }, { passive: true });
  window.addEventListener('resize', () => { box.hidden = true; });

  copy.addEventListener('click', async () => {
    if (!selection) return;
    const feedback = [`${document.title} ${location.pathname}`, selection, note.value.trim()].filter(Boolean).join('\n');
    try {
      await navigator.clipboard.writeText(feedback);
      status.textContent = '已复制，可粘贴到对话。';
    } catch {
      status.textContent = feedback;
    }
  });
})();
