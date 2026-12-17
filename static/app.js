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

  const aiSettingsForm = document.getElementById('ai-settings-form');
  const aiSettingsStatus = document.getElementById('ai-settings-status');
  const aiSettingsDelete = document.getElementById('ai-settings-delete');
  const aiChatForm = document.getElementById('ai-chat-form');
  const aiChatInput = document.getElementById('ai-chat-input');
  const aiChatMessages = document.getElementById('ai-chat-messages');
  let aiConfigured = false;
  const aiConversation = [];

  if (aiSettingsForm) {
    const keyField = aiSettingsForm.elements.api_key;
    const providerField = aiSettingsForm.elements.provider;
    const modelField = aiSettingsForm.elements.model;
    const submit = aiSettingsForm.querySelector('[type="submit"]');
    let settingsReady = false;
    const defaultModels = new Map([...providerField.options].map((option) => [option.value, option.dataset.defaultModel]));
    let selectionChanged = false;
    providerField.addEventListener('change', () => {
      selectionChanged = true;
      modelField.value = defaultModels.get(providerField.value) || '';
      keyField.value = '';
      if (!settingsReady) return;
      aiSettingsStatus.textContent = '请填写所选服务商的 API Key。默认模型可以手动修改。';
    });
    modelField.addEventListener('input', () => { selectionChanged = true; });
    request('/api/ai/settings', 'GET', null).then((settings) => {
      if (settings.enabled === false) {
        aiSettingsStatus.textContent = '服务器已关闭个人 AI。可以预览模型，暂时不能保存或调用。';
        return;
      }
      if (!Array.isArray(settings.providers) || !settings.providers.length) throw new Error('服务商列表为空');
      const selected = providerField.value;
      const editedModel = modelField.value;
      defaultModels.clear();
      providerField.replaceChildren(...settings.providers.map(({ id, label, default_model }) => {
        defaultModels.set(id, default_model);
        return new Option(label, id);
      }));
      if (settings.configured && !defaultModels.has(settings.provider)) {
        providerField.add(new Option(`${settings.provider}（暂不可用）`, settings.provider));
      }
      providerField.value = settings.provider;
      modelField.value = settings.model || defaultModels.get(settings.provider) || '';
      if (selectionChanged && defaultModels.has(selected)) {
        providerField.value = selected;
        modelField.value = editedModel;
      }
      keyField.disabled = false;
      aiChatForm.querySelector('textarea').disabled = false;
      aiChatForm.querySelector('button').disabled = false;
      settingsReady = true;
      aiConfigured = settings.configured;
      submit.disabled = false;
      aiSettingsDelete.hidden = !aiConfigured;
      aiSettingsStatus.textContent = aiConfigured
        ? `已连接个人 AI（${settings.model}）。保存新 Key 可替换；留空会保留现有 Key。`
        : '尚未连接个人 AI。请填写所选服务商的 API Key。';
    }).catch(() => {
      aiSettingsStatus.classList.add('error-text');
      aiSettingsStatus.textContent = '暂时无法加载个人 AI 设置，当前不能保存或调用。请刷新重试。';
    });

    aiSettingsForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!settingsReady || submit.disabled) return;
      submit.disabled = true;
      aiSettingsStatus.textContent = '正在安全保存…';
      try {
        const settings = await request('/api/ai/settings', 'POST', {
          api_key: keyField.value,
          provider: providerField.value,
          model: modelField.value.trim(),
        });
        aiConfigured = settings.configured;
        keyField.value = '';
        aiSettingsDelete.hidden = !aiConfigured;
        aiSettingsStatus.textContent = `已连接个人 AI（${settings.model}）。AI 对话和内容生产将使用你的账号。`;
      } catch (error) {
        aiSettingsStatus.textContent = error.message;
        aiSettingsStatus.classList.add('error-text');
      } finally {
        submit.disabled = false;
      }
    });

    aiSettingsDelete.addEventListener('click', async () => {
      aiSettingsDelete.disabled = true;
      try {
        await request('/api/ai/settings', 'DELETE', {});
        aiConfigured = false;
        aiSettingsDelete.hidden = true;
        aiSettingsStatus.textContent = '已移除个人 AI Key；之后的 AI 功能需要重新配置。';
      } catch (error) {
        aiSettingsStatus.textContent = error.message;
      } finally {
        aiSettingsDelete.disabled = false;
      }
    });
  }

  if (aiChatForm) {
    const appendChatMessage = (role, content, error = false) => {
      const message = document.createElement('p');
      message.className = `ai-chat-message ${role}${error ? ' error-text' : ''}`;
      message.textContent = content;
      aiChatMessages.append(message);
      aiChatMessages.scrollTop = aiChatMessages.scrollHeight;
    };
    aiChatForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const content = aiChatInput.value.trim();
      if (!content) return;
      aiChatInput.value = '';
      aiChatMessages.querySelector('.hint')?.remove();
      aiConversation.push({ role: 'user', content });
      appendChatMessage('user', content);
      const sendButton = aiChatForm.querySelector('button');
      sendButton.disabled = true;
      try {
        const result = await request('/api/ai/chat', 'POST', { messages: aiConversation.slice(-20) });
        aiConversation.push({ role: 'assistant', content: result.reply });
        appendChatMessage('assistant', result.reply);
      } catch (error) {
        aiConversation.pop();
        appendChatMessage('assistant', error.message, true);
        aiChatInput.value = content;
      } finally {
        sendButton.disabled = false;
        aiChatInput.focus();
      }
    });
  }

  const profileForm = document.getElementById('profile-form');
  if (profileForm) {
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
        profileSelect.value = String(created.id);
        setStatus(created.updated ? '画像已更新。' : '画像已建立。');
        window.location.reload();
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
      const favoriteButton = event.target.closest('.delete-favorite');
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
    const columnRecommendations = document.getElementById('column-recommendations');
    const topicRecommendations = document.getElementById('topic-recommendations');
    const recommendColumnsButton = document.getElementById('recommend-columns');
    const recommendTopicsButton = document.getElementById('recommend-topics');
    const publishingPlanForm = document.getElementById('publishing-plan-form');
    const publishingPlanFields = Object.fromEntries(['growth_stage', 'posts_per_week', 'fixed_ratio', 'growth_ratio', 'test_ratio'].map((key) => [key, publishingPlanForm.elements[key]]));
    const publishingPlanStatus = document.getElementById('publishing-plan-status');
    let publishingPlan = null;
    let columns = [];
    let topics = [];
    let suggestedColumns = [];
    let suggestedTopics = [];
    const typeLabels = { fixed: '固定栏目', growth: '引流栏目', test: '测试栏目' };
    const columnTypes = ['fixed', 'growth', 'test'];
    const stageDefaults = {
      exploration: { posts_per_week: 4, fixed_ratio: 40, growth_ratio: 40, test_ratio: 20 },
      growth: { posts_per_week: 5, fixed_ratio: 30, growth_ratio: 50, test_ratio: 20 },
      stable: { posts_per_week: 4, fixed_ratio: 50, growth_ratio: 30, test_ratio: 20 },
      mature: { posts_per_week: 3, fixed_ratio: 45, growth_ratio: 35, test_ratio: 20 },
    };
    const updatePlanTotal = () => {
      const total = ['fixed_ratio', 'growth_ratio', 'test_ratio'].reduce((sum, key) => sum + (Number(publishingPlanFields[key].value) || 0), 0);
      const label = document.getElementById('publishing-plan-total');
      label.textContent = `比例合计 ${total}%`;
      label.classList.toggle('error-text', total !== 100);
    };
    const loadPublishingPlan = async () => {
      try {
        const plan = await request('/api/publishing-plan', 'GET');
        if (plan.configured) {
          publishingPlan = plan;
          for (const [key, field] of Object.entries(publishingPlanFields)) field.value = plan[key];
          publishingPlanStatus.textContent = '发布计划已保存。选题建议会优先按你的每周发布量和栏目比例分配。';
        }
        updatePlanTotal();
      } catch (error) { publishingPlanStatus.textContent = error.message; publishingPlanStatus.classList.add('error-text'); }
    };
    publishingPlanFields.growth_stage.addEventListener('change', () => {
      const defaults = stageDefaults[publishingPlanFields.growth_stage.value];
      for (const [key, value] of Object.entries(defaults)) publishingPlanFields[key].value = value;
      publishingPlanStatus.textContent = '已载入该成长阶段的建议值，可按自己的产能调整后保存。';
      publishingPlanStatus.classList.remove('error-text');
      updatePlanTotal();
    });
    ['fixed_ratio', 'growth_ratio', 'test_ratio'].forEach((key) => publishingPlanFields[key].addEventListener('input', updatePlanTotal));
    publishingPlanForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const payload = Object.fromEntries(new FormData(publishingPlanForm).entries());
      for (const key of ['posts_per_week', 'fixed_ratio', 'growth_ratio', 'test_ratio']) payload[key] = Number(payload[key]);
      publishingPlanStatus.classList.remove('error-text');
      try {
        publishingPlan = await request('/api/publishing-plan', 'POST', payload);
        publishingPlanStatus.textContent = '发布计划已保存。下一步按栏目比例规划本周选题。';
        await refreshWorkflow();
      } catch (error) {
        publishingPlanStatus.textContent = error.message;
        publishingPlanStatus.classList.add('error-text');
      }
    });
    const setFormStatus = (id, message, isError = false) => {
      const el = document.getElementById(id);
      el.textContent = message;
      el.classList.toggle('error-text', isError);
    };
    const refreshWorkflow = async () => {
      try {
        [columns, topics, publishingPlan] = await Promise.all([request('/api/columns', 'GET'), request('/api/topics', 'GET'), request('/api/publishing-plan', 'GET')]);
        document.getElementById('column-count').textContent = `${columns.length} 个栏目`;
        document.getElementById('topic-count').textContent = `${topics.length} 个选题`;
        recommendTopicsButton.disabled = !columns.length || !publishingPlan.configured;
        const openTopicIds = new Set([...columnList.querySelectorAll('.topic-detail[open]')].map((item) => item.dataset.topicId));
        const openCreateForms = new Set([...columnList.querySelectorAll('.topic-create[open]')].map((item) => item.dataset.columnId));
        const renderColumn = (c) => {
          const nestedTopics = topics.filter((t) => Number(t.column_id) === Number(c.id));
          const topicMarkup = nestedTopics.length ? nestedTopics.map((t) => `<details class="topic-detail" data-topic-id="${t.id}" ${openTopicIds.has(String(t.id)) ? 'open' : ''}>
            <summary>${escapeHTML(t.title)}<span class="topic-open-label">点开展开</span></summary>
            <div class="topic-content">
              ${t.audience_need ? `<p class="profile-meta"><b>受众需求</b>${escapeHTML(t.audience_need)}</p>` : ''}
              ${t.core_angle ? `<p class="workflow-detail"><b>核心角度</b>${escapeHTML(t.core_angle)}</p>` : ''}
              ${t.hook ? `<p class="workflow-detail"><b>开场钩子</b>${escapeHTML(t.hook)}</p>` : ''}
              <button class="button secondary make-script" type="button">${t.script ? '重新生成拍摄文案与脚本' : '生成拍摄文案与脚本'}</button>
              ${t.script ? `<a class="button secondary" href="/topics/${Number(t.id)}/script">打开拍摄文案与脚本 →</a>` : '<p class="hint script-hint">生成后，脚本会显示在这里。</p>'}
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
        };
        columnList.innerHTML = columnTypes.map((type) => {
          const cards = columns.filter((column) => column.column_type === type);
          return `<section class="column-lane" aria-label="${typeLabels[type]}">
            <h4>${typeLabels[type]}</h4>
            ${cards.length ? cards.map(renderColumn).join('') : '<div class="empty-state compact-empty">暂无栏目</div>'}
          </section>`;
        }).join('');
      } catch (error) {
        setFormStatus('column-status', error.message, true);
      }
    };
    columnForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const payload = Object.fromEntries(new FormData(columnForm).entries());
      try {
        await request('/api/columns', 'POST', payload);
        columnForm.reset();
        setFormStatus('column-status', '栏目已保存。');
        await refreshWorkflow();
      } catch (error) { setFormStatus('column-status', error.message, true); }
    });
    loadPublishingPlan();
    recommendColumnsButton.addEventListener('click', async () => {
      const status = document.getElementById('recommendation-status');
      recommendColumnsButton.disabled = true;
      status.textContent = '正在结合画像和博主库整理栏目建议…';
      try {
        const data = await request('/api/recommendations/columns', 'POST', {});
        suggestedColumns = columnTypes.flatMap((type) => data.columns.filter((item) => item.column_type === type));
        columnRecommendations.innerHTML = suggestedColumns.map((item, index) => `<article class="recommendation-card">
          <span class="type-pill ${escapeHTML(item.column_type)}">${escapeHTML(typeLabels[item.column_type] || item.column_type)}</span><h4>${escapeHTML(item.name)}</h4>
          <p><b>栏目目标</b>${escapeHTML(item.goal)}</p><p><b>内容形式</b>${escapeHTML(item.format)}</p>
          <p><b>更新节奏</b>${escapeHTML(item.cadence)}</p>${item.hypothesis ? `<p><b>测试假设</b>${escapeHTML(item.hypothesis)}</p>` : ''}<p>${escapeHTML(item.reason)}</p>
          <button class="button secondary choose-column-recommendation" data-index="${index}" type="button">选择并加入栏目</button></article>`).join('');
        status.textContent = data.ai_recommended ? '根据你的画像与博主库生成了专属建议。' : '这是基于现有画像的基础建议；配置 AI 后可获得更细的个性化策划。';
      } catch (error) { status.textContent = error.message; status.classList.add('error-text'); }
      finally { recommendColumnsButton.disabled = false; }
    });
    recommendTopicsButton.addEventListener('click', async () => {
      const status = document.getElementById('topic-recommendation-status');
      status.textContent = '正在按已选栏目规划选题…';
      try {
        const data = await request('/api/recommendations/topics', 'POST', {column_ids: columns.map((item) => item.id)});
        suggestedTopics = data.topics;
        topicRecommendations.innerHTML = suggestedTopics.map((item, index) => {
          const column = columns.find((entry) => Number(entry.id) === Number(item.column_id));
          return `<article class="recommendation-card topic-suggestion"><span class="counter">${escapeHTML(column?.name || '栏目')}</span><h4>${escapeHTML(item.title)}</h4><p><b>受众需求</b>${escapeHTML(item.audience_need)}</p><p><b>核心角度</b>${escapeHTML(item.core_angle)}</p><p><b>开场钩子</b>${escapeHTML(item.hook)}</p><button class="button secondary choose-topic-recommendation" data-index="${index}" type="button">加入这个选题</button></article>`;
        }).join('');
        status.textContent = data.ai_recommended ? '选题建议已按本周发布量和栏目比例生成。' : '已按本周发布量和栏目比例生成基础选题建议，可继续编辑后使用。';
      } catch (error) { status.textContent = error.message; status.classList.add('error-text'); }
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
      const chooseColumn = event.target.closest('.choose-column-recommendation');
      const chooseTopic = event.target.closest('.choose-topic-recommendation');
      const deleteColumn = event.target.closest('.delete-column');
      const deleteTopic = event.target.closest('.delete-topic');
      try {
        if (chooseColumn) {
          const item = suggestedColumns[Number(chooseColumn.dataset.index)];
          await request('/api/columns', 'POST', item);
          chooseColumn.disabled = true;
          chooseColumn.textContent = '已加入栏目';
          await refreshWorkflow();
        } else if (chooseTopic) {
          const item = suggestedTopics[Number(chooseTopic.dataset.index)];
          await request('/api/topics', 'POST', item);
          chooseTopic.disabled = true;
          chooseTopic.textContent = '已加入选题';
          await refreshWorkflow();
        } else if (makeScript) {
          const card = makeScript.closest('[data-topic-id]');
          makeScript.disabled = true;
          makeScript.textContent = '正在生成…';
          const result = await request(`/api/topics/${card.dataset.topicId}/script`, 'POST', {});
          await refreshWorkflow();
          columnList.querySelector('.topic-status')?.replaceChildren(document.createTextNode(result.ai_generated ? '已用你的 AI 生成并保存脚本。' : '脚本草稿已保存（连接个人 AI 后可生成完整成稿）。'));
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
