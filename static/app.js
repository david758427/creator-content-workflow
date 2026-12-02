(() => {
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const request = async (url, method, body) => {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || '操作失败，请稍后重试。');
    return data;
  };
  const escapeHTML = (value) => String(value || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  const profileForm = document.getElementById('profile-form');
  if (profileForm) {
    const profileList = document.getElementById('profile-list');
    const profileSelect = document.getElementById('analysis-profile');
    const favoriteList = document.getElementById('favorite-list');
    const status = document.getElementById('record-status');
    const preview = document.getElementById('camera-preview');
    const emptyPreview = document.getElementById('preview-empty');
    const startButton = document.getElementById('start-recording');
    const stopButton = document.getElementById('stop-recording');
    const analyzeButton = document.getElementById('analyze-recording');
    const resultBox = document.getElementById('analysis-result');
    const consent = document.getElementById('analysis-consent');
    let stream = null;
    let videoRecorder = null;
    let audioRecorder = null;
    let videoParts = [];
    let audioParts = [];
    let videoBlob = null;
    let audioBlob = null;
    let previewUrl = null;
    let maxDurationTimer = null;

    const setStatus = (message, isError = false) => {
      status.textContent = message;
      status.classList.toggle('error-text', isError);
    };

    profileForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = new FormData(profileForm);
      const payload = Object.fromEntries(form.entries());
      try {
        const created = await request('/api/profiles', 'POST', payload);
        const option = document.createElement('option');
        option.value = created.id;
        option.textContent = payload.name;
        profileSelect.append(option);
        profileSelect.value = String(created.id);
        const empty = document.getElementById('empty-profiles');
        if (empty) empty.remove();
        const card = document.createElement('article');
        card.className = 'profile-card';
        card.dataset.profileId = created.id;
        card.innerHTML = `<div class="card-head"><div><p class="eyebrow">${escapeHTML(payload.platform || '创作者')}</p><h3>${escapeHTML(payload.name)}</h3></div><button class="icon-button delete-profile" type="button" aria-label="删除 ${escapeHTML(payload.name)}">×</button></div><p class="profile-meta">${escapeHTML(payload.audience || '尚未填写目标受众')}</p>`;
        profileList.prepend(card);
        profileForm.reset();
        setStatus('画像已保存。现在可以录制短视频做分析。');
      } catch (error) {
        setStatus(error.message, true);
      }
    });

    document.getElementById('favorite-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const payload = Object.fromEntries(form.entries());
      try {
        const created = await request('/api/favorites', 'POST', payload);
        document.getElementById('empty-favorites')?.remove();
        const card = document.createElement('article');
        card.className = 'favorite-card';
        card.dataset.favoriteId = created.id;
        const safeUrl = /^https:\/\//i.test(payload.profile_url || '') ? payload.profile_url : '';
        const link = safeUrl ? `<a class="profile-link" href="${escapeHTML(safeUrl)}" target="_blank" rel="noreferrer">查看主页 ↗</a>` : '';
        card.innerHTML = `<div class="card-head"><div><p class="eyebrow">${escapeHTML(payload.platform || '创作者')}${payload.niche ? ` · ${escapeHTML(payload.niche)}` : ''}</p><h3>${escapeHTML(payload.name)}</h3></div><button class="icon-button delete-favorite" type="button" aria-label="从我的博主库移除 ${escapeHTML(payload.name)}">×</button></div>${link}${payload.notes ? `<p class="profile-meta">${escapeHTML(payload.notes)}</p>` : ''}`;
        favoriteList.prepend(card);
        event.currentTarget.reset();
        const count = document.getElementById('favorite-count');
        count.textContent = `${favoriteList.querySelectorAll('.favorite-card').length} 个`;
      } catch (error) {
        window.alert(error.message);
      }
    });

    document.addEventListener('click', async (event) => {
      const profileButton = event.target.closest('.delete-profile');
      const favoriteButton = event.target.closest('.delete-favorite');
      if (profileButton) {
        const card = profileButton.closest('[data-profile-id]');
        if (!window.confirm('删除这位创作者及其分析记录？')) return;
        try {
          await request(`/api/profiles/${card.dataset.profileId}`, 'DELETE');
          card.remove();
          profileSelect.querySelector(`option[value="${card.dataset.profileId}"]`)?.remove();
          if (!profileSelect.value) profileSelect.value = profileSelect.options[0]?.value || '';
          if (!profileList.querySelector('.profile-card')) profileList.innerHTML = '<div id="empty-profiles" class="empty-state">你的创作者画像会显示在这里。</div>';
          setStatus('创作者画像已删除。');
        } catch (error) { setStatus(error.message, true); }
      }
      if (favoriteButton) {
        const card = favoriteButton.closest('[data-favorite-id]');
        try {
          await request(`/api/favorites/${card.dataset.favoriteId}`, 'DELETE');
          card.remove();
          if (!favoriteList.querySelector('.favorite-card')) favoriteList.innerHTML = '<div id="empty-favorites" class="empty-state">添加你喜欢的博主，逐渐积累灵感来源。</div>';
          document.getElementById('favorite-count').textContent = `${favoriteList.querySelectorAll('.favorite-card').length} 个`;
        } catch (error) { window.alert(error.message); }
      }
    });

    startButton.addEventListener('click', async () => {
      if (!profileSelect.value) return setStatus('请先选择或保存一位创作者。', true);
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return setStatus('当前浏览器不支持摄像头录制。', true);
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 } }, audio: true });
        preview.srcObject = stream;
        preview.controls = false;
        preview.classList.add('active');
        emptyPreview.hidden = true;
        videoParts = [];
        audioParts = [];
        videoRecorder = new MediaRecorder(stream);
        videoRecorder.ondataavailable = (event) => { if (event.data.size) videoParts.push(event.data); };
        videoRecorder.start(250);
        const audioTracks = stream.getAudioTracks();
        if (audioTracks.length) {
          audioRecorder = new MediaRecorder(new MediaStream(audioTracks));
          audioRecorder.ondataavailable = (event) => { if (event.data.size) audioParts.push(event.data); };
          audioRecorder.start(250);
        } else audioRecorder = null;
        startButton.disabled = true;
        stopButton.disabled = false;
        analyzeButton.disabled = true;
        resultBox.hidden = true;
        setStatus('正在录制。自然地介绍自己或聊一个熟悉的话题即可。');
        maxDurationTimer = window.setTimeout(() => stopRecording(), 15000);
      } catch (error) {
        setStatus(`无法开启摄像头：${error.message}`, true);
      }
    });

    async function stopRecording() {
      if (!videoRecorder || videoRecorder.state === 'inactive') return;
      window.clearTimeout(maxDurationTimer);
      const stopped = [new Promise((resolve) => videoRecorder.addEventListener('stop', resolve, { once: true }))];
      if (audioRecorder) stopped.push(new Promise((resolve) => audioRecorder.addEventListener('stop', resolve, { once: true })));
      videoRecorder.stop();
      if (audioRecorder?.state !== 'inactive') audioRecorder?.stop();
      await Promise.all(stopped);
      videoBlob = new Blob(videoParts, { type: videoRecorder.mimeType || 'video/webm' });
      audioBlob = audioParts.length ? new Blob(audioParts, { type: audioRecorder.mimeType || 'audio/webm' }) : null;
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      preview.srcObject = null;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(videoBlob);
      preview.src = previewUrl;
      preview.controls = true;
      startButton.disabled = false;
      stopButton.disabled = true;
      analyzeButton.disabled = !consent.checked;
      setStatus('录制完成。原视频仅暂存在浏览器内存，分析前可先预览。');
    }
    stopButton.addEventListener('click', stopRecording);
    consent.addEventListener('change', () => { analyzeButton.disabled = !consent.checked || !videoBlob; });

    async function captureFrames(blob) {
      const source = document.createElement('video');
      source.muted = true;
      source.playsInline = true;
      source.src = URL.createObjectURL(blob);
      await new Promise((resolve, reject) => {
        source.onloadedmetadata = resolve;
        source.onerror = () => reject(new Error('无法读取刚才录制的视频。'));
        source.load();
      });
      const duration = Math.max(0.1, Math.min(source.duration || 15, 15));
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 768 / Math.max(source.videoWidth, source.videoHeight));
      canvas.width = Math.max(1, Math.round(source.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(source.videoHeight * scale));
      const frames = [];
      for (const ratio of [0.16, 0.42, 0.68, 0.9]) {
        source.currentTime = Math.min(duration - 0.04, duration * ratio);
        await new Promise((resolve) => { source.onseeked = resolve; });
        const context = canvas.getContext('2d');
        context.drawImage(source, 0, 0, canvas.width, canvas.height);
        frames.push(canvas.toDataURL('image/jpeg', 0.72));
      }
      URL.revokeObjectURL(source.src);
      return frames;
    }

    const readBase64 = (blob) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',', 2)[1] || '');
      reader.onerror = () => reject(new Error('无法读取录音。'));
      reader.readAsDataURL(blob);
    });

    analyzeButton.addEventListener('click', async () => {
      if (!consent.checked) return setStatus('请先勾选视频分析授权。', true);
      if (!videoBlob || !profileSelect.value) return setStatus('请先选择创作者并录制短视频。', true);
      analyzeButton.disabled = true;
      setStatus('正在提取画面并分析表达特征，请稍候……');
      try {
        const frames = await captureFrames(videoBlob);
        const audioBase64 = audioBlob ? await readBase64(audioBlob) : '';
        const data = await request('/api/analyze', 'POST', {
          profile_id: Number(profileSelect.value),
          consent: true,
          frames,
          audio_base64: audioBase64,
        });
        resultBox.textContent = data.analysis;
        resultBox.hidden = false;
        setStatus('分析完成。结果已保存到当前账号的创作者空间。');
      } catch (error) {
        setStatus(error.message, true);
      } finally {
        analyzeButton.disabled = !consent.checked;
      }
    });
  }
})();
