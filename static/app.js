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
        document.querySelectorAll('select[name="profile_id"]').forEach((select) => {
          const profileOption = document.createElement('option');
          profileOption.value = created.id;
          profileOption.textContent = payload.name;
          select.append(profileOption);
        });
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
      const formElement = event.currentTarget;
      const form = new FormData(formElement);
      const payload = Object.fromEntries(form.entries());
      const submit = formElement.querySelector('button[type="submit"]');
      const favoriteStatus = document.getElementById('favorite-status');
      submit.disabled = true;
      submit.textContent = '正在读取公开主页…';
      favoriteStatus.textContent = '';
      favoriteStatus.classList.remove('error-text');
      try {
        const created = await request('/api/favorites', 'POST', payload);
        document.getElementById('empty-favorites')?.remove();
        const card = document.createElement('article');
        card.className = 'favorite-card';
        card.dataset.favoriteId = created.id;
        const safeUrl = /^https:\/\//i.test(created.profile_url || '') ? created.profile_url : '';
        const link = safeUrl ? `<a class="profile-link" href="${escapeHTML(safeUrl)}" target="_blank" rel="noreferrer">查看主页 ↗</a>` : '';
        card.innerHTML = `<div class="card-head"><div><p class="eyebrow">${escapeHTML(created.platform || '创作者')}</p><h3>${escapeHTML(created.page_title || created.name)}</h3></div><button class="icon-button delete-favorite" type="button" aria-label="从我的博主库移除 ${escapeHTML(created.name)}">×</button></div>${link}${created.page_description ? `<p class="profile-meta">${escapeHTML(created.page_description)}</p>` : ''}${created.analysis ? `<details class="recognition-details" open><summary>自动识别结果</summary><pre>${escapeHTML(created.analysis)}</pre></details>` : ''}`;
        favoriteList.prepend(card);
        formElement.reset();
        const count = document.getElementById('favorite-count');
        count.textContent = `${favoriteList.querySelectorAll('.favorite-card').length} 个`;
        favoriteStatus.textContent = created.ai_recognized ? '主页已读取，AI 内容识别完成。' : '主页链接已加入；下方已显示自动提取结果或抓取限制。';
      } catch (error) {
        favoriteStatus.textContent = error.message;
        favoriteStatus.classList.add('error-text');
      } finally {
        submit.disabled = false;
        submit.textContent = '识别并加入博主库';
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

    const columnForm = document.getElementById('column-form');
    const columnList = document.getElementById('column-list');
    let columns = [];
    let topics = [];
    const typeLabels = { fixed: '固定栏目', growth: '引流栏目', test: '测试栏目' };
    const setFormStatus = (id, message, isError = false) => {
      const el = document.getElementById(id);
      el.textContent = message;
      el.classList.toggle('error-text', isError);
    };
    const refreshWorkflow = async () => {
      try {
        [columns, topics] = await Promise.all([request('/api/columns', 'GET'), request('/api/topics', 'GET')]);
        document.getElementById('column-count').textContent = `${columns.length} 个栏目`;
        document.getElementById('topic-count').textContent = `${topics.length} 个选题`;
        const openTopicIds = new Set([...columnList.querySelectorAll('.topic-detail[open]')].map((item) => item.dataset.topicId));
        const openCreateForms = new Set([...columnList.querySelectorAll('.topic-create[open]')].map((item) => item.dataset.columnId));
        columnList.innerHTML = columns.length ? columns.map((c) => {
          const nestedTopics = topics.filter((t) => Number(t.column_id) === Number(c.id));
          const topicMarkup = nestedTopics.length ? nestedTopics.map((t) => `<details class="topic-detail" data-topic-id="${t.id}" ${openTopicIds.has(String(t.id)) ? 'open' : ''}>
            <summary>${escapeHTML(t.title)}<span class="topic-open-label">点开展开</span></summary>
            <div class="topic-content">
              ${t.audience_need ? `<p class="profile-meta"><b>受众需求</b>${escapeHTML(t.audience_need)}</p>` : ''}
              ${t.core_angle ? `<p class="workflow-detail"><b>核心角度</b>${escapeHTML(t.core_angle)}</p>` : ''}
              ${t.hook ? `<p class="workflow-detail"><b>开场钩子</b>${escapeHTML(t.hook)}</p>` : ''}
              <button class="button secondary make-script" type="button">${t.script ? '重新生成拍摄文案与脚本' : '生成拍摄文案与脚本'}</button>
              ${t.script ? `<details class="script-details" open><summary>拍摄文案与脚本</summary><pre>${escapeHTML(t.script)}</pre></details>` : '<p class="hint script-hint">生成后，脚本会显示在这里。</p>'}
              <button class="icon-button delete-topic" type="button" aria-label="删除选题 ${escapeHTML(t.title)}">删除选题</button>
            </div>
          </details>`).join('') : '<div class="empty-state compact-empty">这个栏目还没有选题。</div>';
          return `<article class="workflow-item column-card" data-column-id="${c.id}">
          <div class="card-head"><div><span class="type-pill ${escapeHTML(c.column_type)}">${escapeHTML(typeLabels[c.column_type] || c.column_type)}</span><h4>${escapeHTML(c.name)}</h4></div><button class="icon-button delete-column" type="button" aria-label="删除栏目 ${escapeHTML(c.name)}">×</button></div>
          <p class="profile-meta">${escapeHTML(c.profile_name)}${c.goal ? ` · ${escapeHTML(c.goal)}` : ''}</p>
          <p class="workflow-detail">${escapeHTML([c.format, c.cadence, c.hypothesis].filter(Boolean).join(' · '))}</p>
          <div class="column-topics"><div class="section-heading compact"><h5>选题</h5><span class="counter">${nestedTopics.length} 个</span></div>
          <details class="topic-create" data-column-id="${c.id}" ${openCreateForms.has(String(c.id)) ? 'open' : ''}><summary>＋ 在此栏目创建选题</summary>
            <form class="workflow-form inline-topic-form">
              <input type="hidden" name="column_id" value="${c.id}">
              <label>选题名称<input name="title" maxlength="240" placeholder="这条内容具体讲什么？" required></label>
              <label>受众需求<input name="audience_need" placeholder="观众为什么会关心"></label>
              <label>核心角度<textarea name="core_angle" rows="2" placeholder="你的判断或独特切入点"></textarea></label>
              <label>开场钩子<input name="hook" placeholder="第一句话怎么让人愿意听下去"></label>
              <button class="button primary" type="submit">保存选题</button><p class="status topic-status" role="status"></p>
            </form>
          </details>${topicMarkup}</div></article>`;
        }).join('') : '<div class="empty-state">保存栏目后会显示在这里。</div>';
      } catch (error) {
        setFormStatus('column-status', error.message, true);
      }
    };
    columnForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const payload = Object.fromEntries(new FormData(columnForm).entries());
      payload.profile_id = Number(payload.profile_id);
      try {
        await request('/api/columns', 'POST', payload);
        columnForm.reset();
        setFormStatus('column-status', '栏目已保存。');
        await refreshWorkflow();
      } catch (error) { setFormStatus('column-status', error.message, true); }
    });
    columnList.addEventListener('submit', async (event) => {
      const form = event.target.closest('.inline-topic-form');
      if (!form) return;
      event.preventDefault();
      const payload = Object.fromEntries(new FormData(form).entries());
      payload.column_id = Number(payload.column_id);
      const status = form.querySelector('.topic-status');
      try {
        await request('/api/topics', 'POST', payload);
        await refreshWorkflow();
      } catch (error) {
        status.textContent = error.message;
        status.classList.add('error-text');
      }
    });
    document.addEventListener('click', async (event) => {
      const makeScript = event.target.closest('.make-script');
      const deleteColumn = event.target.closest('.delete-column');
      const deleteTopic = event.target.closest('.delete-topic');
      try {
        if (makeScript) {
          const card = makeScript.closest('[data-topic-id]');
          makeScript.disabled = true;
          makeScript.textContent = '正在生成…';
          const result = await request(`/api/topics/${card.dataset.topicId}/script`, 'POST', {});
          await refreshWorkflow();
          columnList.querySelector('.topic-status')?.replaceChildren(document.createTextNode(result.ai_generated ? 'AI 脚本已保存。' : '脚本草稿已保存（当前使用结构化模板；配置 AI 服务后可生成完整成稿）。'));
        } else if (deleteColumn) {
          const card = deleteColumn.closest('[data-column-id]');
          if (!window.confirm('删除栏目也会删除它下面的选题和脚本，确定继续吗？')) return;
          await request(`/api/columns/${card.dataset.columnId}`, 'DELETE');
          await refreshWorkflow();
        } else if (deleteTopic) {
          const card = deleteTopic.closest('[data-topic-id]');
          if (!window.confirm('删除这个选题及其脚本？')) return;
          await request(`/api/topics/${card.dataset.topicId}`, 'DELETE');
          await refreshWorkflow();
        }
      } catch (error) {
        columnList.querySelector('.topic-status')?.classList.add('error-text');
        if (columnList.querySelector('.topic-status')) columnList.querySelector('.topic-status').textContent = error.message;
        if (makeScript) { makeScript.disabled = false; makeScript.textContent = '生成脚本草稿'; }
      }
    });
    refreshWorkflow();
  }
})();
