let peer = null;
let activeStream = null;
let currentCall = null;
let statsTimer = null;

function setStatus(text, color = '#f59e0b') {
  const statusText = document.getElementById('statusText');
  const dot = document.getElementById('statusDot');
  if (statusText) statusText.textContent = text;
  if (dot) {
    dot.style.background = color;
    dot.style.boxShadow = `0 0 12px ${color}`;
  }
}

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function showPanel(panelId) {
  document.getElementById('roleSelect').hidden = true;
  document.getElementById('senderPanel').hidden = true;
  document.getElementById('receiverPanel').hidden = true;
  if (panelId) {
    document.getElementById(panelId).hidden = false;
  }
}

function resetApp() {
  if (statsTimer) clearInterval(statsTimer);
  if (activeStream) {
    activeStream.getTracks().forEach((t) => t.stop());
    activeStream = null;
  }
  if (currentCall) {
    currentCall.close();
    currentCall = null;
  }
  if (peer) {
    peer.destroy();
    peer = null;
  }
  document.getElementById('localVideo').srcObject = null;
  document.getElementById('remoteVideo').srcObject = null;
  document.getElementById('senderPlaceholder').hidden = false;
  document.getElementById('receiverPlaceholder').hidden = false;
  document.getElementById('roleSelect').hidden = false;
  document.getElementById('senderPanel').hidden = true;
  document.getElementById('receiverPanel').hidden = true;
  setStatus('Mod seçimi bekleniyor', '#f59e0b');
}

function tuneSenderForLowLatency(call) {
  const pc = call.peerConnection;
  if (!pc) return;
  const targetFps = Number(document.getElementById('fpsSelect').value) || 24;
  pc.getSenders().forEach((sender) => {
    if (sender.track && sender.track.kind === 'video') {
      const params = sender.getParameters();
      params.encodings = params.encodings && params.encodings.length ? params.encodings : [{}];
      params.encodings[0].maxBitrate = 2200000;
      params.encodings[0].maxFramerate = targetFps;
      params.degradationPreference = 'maintain-framerate';
      sender.setParameters(params).catch(() => {});
    }
  });
}

function initSender() {
  showPanel('senderPanel');
  const code = generateCode();
  document.getElementById('myRoomCode').textContent = code;
  document.getElementById('senderPeerState').textContent = 'İzleyici bekleniyor...';
  setStatus('Kod hazırlanıyor...', '#f59e0b');

  if (typeof Peer === 'undefined') {
    setStatus('PeerJS yüklenemedi', '#ef4444');
    return;
  }

  peer = new Peer(`pcast-${code}`, { debug: 0 });

  peer.on('open', () => {
    setStatus('Kod hazır — Paylaşmaya başla', '#22c55e');
  });

  peer.on('call', (call) => {
    if (!activeStream) {
      call.close();
      return;
    }
    currentCall = call;
    call.answer(activeStream);
    tuneSenderForLowLatency(call);
    document.getElementById('senderPeerState').textContent = 'İzleyici bağlandı (Düşük kasma aktif)';
    setStatus('Canlı yansıtılıyor', '#22c55e');

    call.on('close', () => {
      document.getElementById('senderPeerState').textContent = 'İzleyici ayrıldı';
      setStatus('Kod hazır — İzleyici bekleniyor', '#22c55e');
    });
  });

  peer.on('error', (err) => {
    setStatus(`Bağlantı hatası: ${err.type}`, '#ef4444');
  });
}

async function startScreenShare() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    setStatus('Bu tarayıcı ekran paylaşımını desteklemiyor', '#ef4444');
    return;
  }

  const fps = Number(document.getElementById('fpsSelect').value) || 24;

  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: fps, max: fps },
        width: { ideal: 1280, max: 1920 },
        height: { ideal: 720, max: 1080 }
      },
      audio: false
    });

    activeStream = stream;
    const localVideo = document.getElementById('localVideo');
    localVideo.srcObject = stream;
    document.getElementById('senderPlaceholder').hidden = true;
    setStatus('Ekran yakalandı — Kodu gir ve bağlan', '#22c55e');

    stream.getVideoTracks()[0].onended = () => {
      setStatus('Ekran paylaşımı durduruldu', '#f59e0b');
      document.getElementById('senderPlaceholder').hidden = false;
    };

    if (currentCall) {
      tuneSenderForLowLatency(currentCall);
    }
  } catch (e) {
    setStatus('Ekran paylaşımı iptal edildi', '#ef4444');
  }
}

function copyCode() {
  const code = document.getElementById('myRoomCode').textContent;
  if (code && code !== '------' && navigator.clipboard) {
    navigator.clipboard.writeText(code).then(() => {
      setStatus(`Kod kopyalandı: ${code}`, '#22c55e');
    }).catch(() => {});
  }
}

function initReceiver() {
  showPanel('receiverPanel');
  document.getElementById('receiverState').textContent = 'Kod gir ve Bağlan\'a bas';
  setStatus('İzleme modu hazır', '#22c55e');

  if (typeof Peer === 'undefined') {
    setStatus('PeerJS yüklenemedi', '#ef4444');
    return;
  }

  peer = new Peer(undefined, { debug: 0 });
  peer.on('error', (err) => {
    setStatus(`Hata: ${err.type}`, '#ef4444');
    document.getElementById('receiverState').textContent = 'Kod bulunamadı veya bağlantı hatası';
  });
}

function connectToSender() {
  const raw = document.getElementById('joinCodeInput').value.trim().toUpperCase();
  if (raw.length < 4) {
    setStatus('Geçerli bir oda kodu gir', '#ef4444');
    return;
  }
  if (!peer) initReceiver();

  setStatus('Bağlanılıyor...', '#f59e0b');
  document.getElementById('receiverState').textContent = 'Gönderici aranıyor...';

  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 2;
  const dummyStream = canvas.captureStream(1);

  const call = peer.call(`pcast-${raw}`, dummyStream);
  currentCall = call;

  call.on('stream', (remoteStream) => {
    const video = document.getElementById('remoteVideo');
    video.srcObject = remoteStream;
    document.getElementById('receiverPlaceholder').hidden = true;
    setStatus('Ekran yansıtılıyor', '#22c55e');
    document.getElementById('receiverState').textContent = `Bağlı — Oda: ${raw}`;
    startStatsMonitor(call.peerConnection);
  });

  call.on('close', () => {
    setStatus('Yayın sonlandı', '#f59e0b');
    document.getElementById('receiverState').textContent = 'Bağlantı kapandı';
  });
}

function startStatsMonitor(pc) {
  if (statsTimer) clearInterval(statsTimer);
  if (!pc) return;
  let lastBytes = 0;
  let lastTs = 0;

  statsTimer = setInterval(async () => {
    if (pc.connectionState !== 'connected') return;
    const report = await pc.getStats();
    report.forEach((stat) => {
      if (stat.type === 'inbound-rtp' && stat.kind === 'video') {
        const now = stat.timestamp;
        const bytes = stat.bytesReceived || 0;
        let kbps = 0;
        if (lastTs && now > lastTs) {
          kbps = Math.round(((bytes - lastBytes) * 8) / (now - lastTs));
        }
        lastBytes = bytes;
        lastTs = now;
        const fps = stat.framesPerSecond ? Math.round(stat.framesPerSecond) : '--';
        document.getElementById('statsText').textContent = `FPS: ${fps} | Hız: ${kbps} kbps`;
      }
    });
  }, 1500);
}

function toggleFullscreen() {
  const stage = document.getElementById('remoteStage');
  if (!document.fullscreenElement) {
    stage.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('chooseSenderBtn').addEventListener('click', initSender);
  document.getElementById('chooseReceiverBtn').addEventListener('click', initReceiver);
  document.getElementById('senderBackBtn').addEventListener('click', resetApp);
  document.getElementById('receiverBackBtn').addEventListener('click', resetApp);
  document.getElementById('shareBtn').addEventListener('click', startScreenShare);
  document.getElementById('copyCodeBtn').addEventListener('click', copyCode);
  document.getElementById('connectBtn').addEventListener('click', connectToSender);
  document.getElementById('fullscreenBtn').addEventListener('click', toggleFullscreen);
  document.getElementById('fpsSelect').addEventListener('change', () => {
    if (currentCall) tuneSenderForLowLatency(currentCall);
  });
});
