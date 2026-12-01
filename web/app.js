const $ = (id) => document.getElementById(id);
const status = (s) => { $('status').textContent = s; };
const portrait = () => matchMedia('(orientation: portrait)').matches;
const fitPip = () => { const v = $('local'); if (v.videoWidth) v.style.aspectRatio = `${v.videoWidth} / ${v.videoHeight}`; };
$('local').onloadedmetadata = $('local').onresize = fitPip;
const setState = (s) => { document.body.dataset.state = s; };
$('agree').onchange = (e) => { $('start').disabled = !e.target.checked; };
$('start').onclick = async () => {
  setState('searching');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: portrait() ? { width: { ideal: 480 }, height: { ideal: 640 } } : { width: { ideal: 640 }, height: { ideal: 480 } }, audio: true });
    $('local').srcObject = stream;
    run(stream);
  } catch { status('Camera/microphone required'); setState('consent'); }
};

function run(stream) {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  const send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  let mem = crypto.randomUUID();
  const deviceId = () => { try { return localStorage.deviceId ||= mem; } catch { return mem; } };
  const join = () => { setState('searching'); status('Looking for someone...'); send({ t: 'join', consent: true, deviceId: deviceId() }); };
  let matchId = null, pc = null, chat = null, pending = [], disconnectTimer;

  const cleanup = () => {
    clearTimeout(disconnectTimer);
    pc?.close(); pc = chat = null; pending = []; matchId = null;
    $('remote').srcObject = null;
    $('log').textContent = ''; $('chat').hidden = true; $('reasons').hidden = true; $('report').disabled = true; clearUnread(); document.body.dataset.chat = '';
  };
  let unread = 0;
  const sheetOpen = () => $('chatbtn').offsetParent === null || document.body.dataset.chat === 'open'; // desktop: sidebar always open
  const clearUnread = () => { unread = 0; $('badge').hidden = true; };
  $('chatbtn').onclick = () => {
    const open = document.body.dataset.chat !== 'open';
    document.body.dataset.chat = open ? 'open' : '';
    if (open) { clearUnread(); $('msg').focus(); }
  };
  const show = (who, text) => { const d = document.createElement('div'); d.textContent = `${who}: ${text}`; $('log').append(d); };
  const setChat = (ch) => {
    chat = ch;
    ch.onopen = () => { if (chat === ch) $('chat').hidden = false; };
    ch.onmessage = (e) => {
      if (chat !== ch || typeof e.data !== 'string') return;
      show('Stranger', e.data.slice(0, 500));
      if (!sheetOpen()) { unread++; $('badge').textContent = unread; $('badge').hidden = false; }
    };
  };
  $('chat').onsubmit = (e) => {
    e.preventDefault();
    const t = $('msg').value.trim().slice(0, 500);
    if (!t || chat?.readyState !== 'open') return;
    chat.send(t); show('You', t); $('msg').value = '';
  };
  const reasons = $('reasons');
  const closeReasons = () => { reasons.hidden = true; $('report').focus(); };
  $('report').onclick = () => { reasons.hidden = false; reasons.querySelector('button').focus(); };
  $('cancel').onclick = closeReasons;
  reasons.querySelectorAll('[data-reason]').forEach((b) => b.onclick = () => {
    reasons.hidden = true;
    if (!matchId) return;
    send({ t: 'report', matchId, reason: b.dataset.reason });
    cleanup(); join(); // server ends the match without requeueing the reporter
  });
  for (const [id, kind, label] of [['mic', 'getAudioTracks', 'Mic'], ['cam', 'getVideoTracks', 'Cam']]) {
    $(id).onclick = () => {
      const on = $(id).getAttribute('aria-pressed') !== 'true';
      stream[kind]().forEach((t) => { t.enabled = on; });
      $(id).setAttribute('aria-pressed', on); $(id).title = `${label} ${on ? 'on' : 'off'}`;
    };
  }
  document.onkeydown = (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!reasons.hidden) { if (e.key === 'Escape') closeReasons(); return; }
    if (!['searching', 'connecting', 'call'].includes(document.body.dataset.state)) return;
    if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'n') $('next').click();
    else if (e.key === 'Escape') $('stop').click();
    else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && !$('chat').hidden) { e.preventDefault(); $('msg').focus(); }
  };
  const end = () => { cleanup(); join(); };
  // server requeues the sender on next; do not join again (join is a no-op while paired)
  const next = () => { if (!matchId) return; send({ t: 'next', matchId }); cleanup(); setState('searching'); status('Looking for someone...'); };
  // ICE failure: leave+join is not rate-limited, unlike next
  const recover = () => { send({ t: 'leave' }); end(); };
  $('next').onclick = next;
  $('stop').onclick = () => { send({ t: 'leave' }); cleanup(); setState('stopped'); status('Stopped'); };
  $('again').onclick = join;

  async function onMatched(m) {
    cleanup();
    matchId = m.matchId;
    const id = matchId;
    pc = new RTCPeerConnection({ iceServers: m.ice ?? [] });
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    pc.ontrack = (e) => { $('remote').srcObject = e.streams[0]; };
    pc.onicecandidate = (e) => e.candidate && send({ t: 'signal', matchId: id, data: { candidate: e.candidate } });
    pc.onconnectionstatechange = () => {
      if (matchId !== id) return;
      clearTimeout(disconnectTimer);
      if (pc.connectionState === 'connected') { setState('call'); $('report').disabled = false; status('Connected'); }
      if (pc.connectionState === 'failed') recover();
      if (pc.connectionState === 'disconnected') disconnectTimer = setTimeout(() => matchId === id && recover(), 5000);
    };
    if (m.initiator) {
      setChat(pc.createDataChannel('chat'));
      await pc.setLocalDescription(await pc.createOffer());
      send({ t: 'signal', matchId: id, data: { sdp: pc.localDescription } });
    } else pc.ondatachannel = (e) => setChat(e.channel);
    setState('connecting'); status('Matched, connecting...');
  }

  async function onSignal(m) {
    if (!pc || m.matchId !== matchId) return;
    const { sdp, candidate } = m.data ?? {};
    if (sdp) {
      await pc.setRemoteDescription(sdp);
      for (const c of pending.splice(0)) await pc.addIceCandidate(c);
      if (sdp.type === 'offer') {
        await pc.setLocalDescription(await pc.createAnswer());
        send({ t: 'signal', matchId, data: { sdp: pc.localDescription } });
      }
    } else if (candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(candidate); else pending.push(candidate);
    }
  }

  ws.onopen = join;
  ws.onclose = () => { cleanup(); setState('error'); status('Disconnected'); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'matched') onMatched(m);
    else if (m.t === 'signal') onSignal(m);
    else if (m.t === 'ended' && m.matchId === matchId) end();
    else if (m.t === 'error') { setState('error'); status(`Error: ${m.code}`); }
  };
}
