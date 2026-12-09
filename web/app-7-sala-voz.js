// ---------- sala de voz: WebRTC entre los que están dentro (malla, hasta ~6 personas) ----------
const VOZ = { dentro: false, local: null, pcs: new Map(), silenciado: false, pantalla: null, audios: new Map(), videos: new Map(), ac: null, pid: null };
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
async function vozEntrar(p) {
  try { VOZ.local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch { toast(_('voz.noMicro'), 'error'); return; }
  VOZ.ice = await llamar(`proyectos/${p.id}/turn`).catch(() => ICE);
  try { if (localStorage.getItem('coop-solo-turn')) VOZ.ice = { ...VOZ.ice, iceTransportPolicy: 'relay' }; } catch {}
  VOZ.dentro = true; VOZ.pid = p.id; VOZ.silenciado = false;
  medirVoz(VOZ.local, OF.yo);
  const r = await llamar(`proyectos/${p.id}/voz`, { accion: 'entrar' });
  for (const otro of r.dentro) if (otro !== r.yo) vozPeer(otro, true);
  dibujarOficina(p);
}
function vozSalir(silencioso) {
  if (!VOZ.dentro) return;
  VOZ.dentro = false;
  for (const pc of VOZ.pcs.values()) try { pc.close(); } catch {}
  VOZ.pcs.clear();
  for (const a of VOZ.audios.values()) a.remove(); VOZ.audios.clear(); VOZ.videos.clear();
  VOZ.local?.getTracks().forEach((tr) => tr.stop()); VOZ.local = null;
  VOZ.pantalla?.getTracks().forEach((tr) => tr.stop()); VOZ.pantalla = null;
  if (VOZ.pid) fetch(`${B}/api/proyectos/${VOZ.pid}/voz`, { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json', 'x-coop': '1' }, body: '{"accion":"salir"}' }).catch(() => {});
  if (!silencioso && OF_P) dibujarOficina(OF_P);
}
window.addEventListener('pagehide', () => vozSalir(true));
function vozPeer(otro, iniciador) {
  if (VOZ.pcs.has(otro)) return VOZ.pcs.get(otro);
  const pc = new RTCPeerConnection(VOZ.ice || ICE);
  pc._educado = OF.yo > otro; pc._ofreciendo = false; pc._ignorar = false;
  VOZ.pcs.set(otro, pc);
  VOZ.local?.getTracks().forEach((tr) => pc.addTrack(tr, VOZ.local));
  VOZ.pantalla?.getTracks().forEach((tr) => pc.addTrack(tr, VOZ.pantalla));
  pc.onicecandidate = (e) => { if (e.candidate) enviarSenal(otro, { ice: e.candidate }); };
  pc.onnegotiationneeded = async () => { try { pc._ofreciendo = true; await pc.setLocalDescription(); enviarSenal(otro, { sdp: pc.localDescription }); } catch {} finally { pc._ofreciendo = false; } };
  pc.ontrack = (e) => {
    const st = e.streams[0];
    if (e.track.kind === 'audio') { let a = VOZ.audios.get(otro); if (!a) { a = document.createElement('audio'); a.autoplay = true; a.playsInline = true; document.body.append(a); VOZ.audios.set(otro, a); } a.srcObject = st; medirVoz(st, otro); }
    else { VOZ.videos.set(otro, new MediaStream([e.track])); e.track.onended = () => { VOZ.videos.delete(otro); pintarPantallas(); }; pintarPantallas(); }
  };
  pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) { VOZ.pcs.delete(otro); VOZ.audios.get(otro)?.remove(); VOZ.audios.delete(otro); VOZ.videos.delete(otro); pintarPantallas(); } };
  return pc;
}
function enviarSenal(para, datos) { if (VOZ.pid) llamar(`proyectos/${VOZ.pid}/senal`, { para, datos }).catch(() => {}); }
async function vozSenal(de, d) {
  if (!VOZ.dentro || !d) return;
  const pc = vozPeer(de, false);
  try {
    if (d.sdp) {
      const choque = d.sdp.type === 'offer' && (pc._ofreciendo || pc.signalingState !== 'stable');
      pc._ignorar = !pc._educado && choque; if (pc._ignorar) return;
      await pc.setRemoteDescription(d.sdp);
      if (d.sdp.type === 'offer') { await pc.setLocalDescription(); enviarSenal(de, { sdp: pc.localDescription }); }
    } else if (d.ice) { try { await pc.addIceCandidate(d.ice); } catch (e) { if (!pc._ignorar) throw e; } }
  } catch (e) { console.warn('voz', e); }
}
function vozSincronizar(p) {
  if (!VOZ.dentro || !OF) return;
  const dentro = new Set(OF.personas.filter((x) => x.voz).map((x) => x.id));
  if (!dentro.has(OF.yo)) { llamar(`proyectos/${p.id}/voz`, { accion: 'entrar', silenciado: VOZ.silenciado }).catch(() => {}); }
  for (const [otro, pc] of VOZ.pcs) if (!dentro.has(otro)) { try { pc.close(); } catch {} VOZ.pcs.delete(otro); VOZ.audios.get(otro)?.remove(); VOZ.audios.delete(otro); VOZ.videos.delete(otro); }
  pintarPantallas();
}
function vozSilenciar(p) { VOZ.silenciado = !VOZ.silenciado; VOZ.local?.getAudioTracks().forEach((tr) => (tr.enabled = !VOZ.silenciado)); llamar(`proyectos/${p.id}/voz`, { accion: 'cambiar', silenciado: VOZ.silenciado }).catch(() => {}); dibujarOficina(p); }
async function vozPantalla(p) {
  try { VOZ.pantalla = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false }); } catch { return; }
  const tr = VOZ.pantalla.getVideoTracks()[0];
  tr.onended = () => vozPantallaParar(p);
  for (const pc of VOZ.pcs.values()) pc.addTrack(tr, VOZ.pantalla);
  VOZ.videos.set(OF.yo, VOZ.pantalla);
  llamar(`proyectos/${p.id}/voz`, { accion: 'cambiar', pantalla: true }).catch(() => {});
  dibujarOficina(p);
}
function vozPantallaParar(p) {
  if (!VOZ.pantalla) return;
  const tr = VOZ.pantalla.getVideoTracks()[0];
  for (const pc of VOZ.pcs.values()) { const s = pc.getSenders().find((x) => x.track === tr); if (s) pc.removeTrack(s); }
  VOZ.pantalla.getTracks().forEach((x) => x.stop()); VOZ.pantalla = null; VOZ.videos.delete(OF.yo);
  llamar(`proyectos/${p.id}/voz`, { accion: 'cambiar', pantalla: false }).catch(() => {});
  dibujarOficina(p);
}
function pintarPantallas() {
  const cont = $('#of-pantallas'); if (!cont) return;
  const ids = [...VOZ.videos.keys()];
  if (!ids.length) { cont.innerHTML = ''; return; }
  const k = ids.join(',');
  if (cont.dataset.k !== k) {
    cont.dataset.k = k;
    cont.innerHTML = ids.map((id) => `<div class="of-pant"><div class="tenue">${_('voz.pantallaDe', { nombre: OF.personas.find((x) => x.id === id)?.persona || '…' })}${id === OF.yo ? ` (${_('tu')})` : ''}</div><video autoplay playsinline muted data-v="${id}"></video></div>`).join('');
  }
  cont.querySelectorAll('video[data-v]').forEach((v) => { const st = VOZ.videos.get(Number(v.dataset.v)); if (st && v.srcObject !== st) v.srcObject = st; });
}
// Quién está hablando (para iluminar su puesto y su fila en la sala).
function medirVoz(stream, plaza) {
  try {
    VOZ.ac = VOZ.ac || new AudioContext();
    const an = VOZ.ac.createAnalyser(); an.fftSize = 512;
    VOZ.ac.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    const tick = () => {
      if (!VOZ.dentro) return;
      an.getByteTimeDomainData(buf); let s = 0; for (const v of buf) s += (v - 128) ** 2;
      const nivel = Math.sqrt(s / buf.length);
      document.querySelector(`[data-hab="${plaza}"]`)?.classList.toggle('hablando', nivel > 6 && !(plaza === OF.yo && VOZ.silenciado));
      setTimeout(tick, 150);
    };
    tick();
  } catch {}
}

