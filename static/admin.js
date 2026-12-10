(() => {
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const detail = document.getElementById('admin-detail');
  const escapeHTML = (value) => String(value || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
  const labels = { fixed: '固定栏目', growth: '引流栏目', test: '测试栏目' };

  async function showUser(userId) {
    detail.innerHTML = '<div class="admin-empty"><h2>正在读取用户空间…</h2></div>';
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        headers: { 'X-CSRF-Token': csrf },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '读取失败，请稍后重试。');
      const profileMap = new Map(data.profiles.map((item) => [Number(item.id), item.name]));
      const columnMap = new Map(data.columns.map((item) => [Number(item.id), item.name]));
      const scriptsByTopic = new Map();
      data.scripts.forEach((script) => {
        if (!scriptsByTopic.has(Number(script.topic_id))) scriptsByTopic.set(Number(script.topic_id), []);
        scriptsByTopic.get(Number(script.topic_id)).push(script);
      });
      const section = (title, count, content) => `<section class="admin-data-section"><div class="section-heading compact"><h3>${title}</h3><span class="counter">${count} 项</span></div>${content || '<div class="empty-state">暂无资料。</div>'}</section>`;
      const profiles = data.profiles.map((p) => `<article class="admin-record"><div class="card-head"><div><span class="type-pill">${escapeHTML(p.platform || '未填写平台')}</span><h4>${escapeHTML(p.name)}</h4></div></div>
        ${[['IP 定位', p.identity_positioning], ['显性表达', p.public_persona], ['价值观与专业实力', p.values_and_strengths], ['职业经历与故事', p.career_stories], ['对标打法', p.reference_strategy]]
          .filter(([, value]) => value).map(([label, value]) => `<p class="admin-field"><b>${label}</b>${escapeHTML(value)}</p>`).join('')}
        <p class="admin-field"><b>目标受众</b>${escapeHTML(p.audience || '未填写')}</p><p class="admin-field"><b>外貌与视觉呈现</b>${escapeHTML(p.appearance || '未填写')}</p><p class="admin-field"><b>性格特点</b>${escapeHTML(p.personality || '未填写')}</p><p class="admin-field"><b>镜头表现力</b>${escapeHTML(p.camera_presence || '未填写')}</p>
        ${p.analysis ? `<details><summary>查看画像分析建议</summary><pre>${escapeHTML(p.analysis)}</pre></details>` : ''}</article>`).join('');
      const favorites = data.favorites.map((f) => {
        const safeUrl = /^https:\/\//i.test(f.profile_url || '') ? f.profile_url : '';
        return `<article class="admin-record"><h4>${escapeHTML(f.page_title || f.name)}</h4><p class="admin-field">${escapeHTML([f.platform, f.niche].filter(Boolean).join(' · ') || '未填写平台或领域')}</p>${safeUrl ? `<p class="admin-field"><a href="${escapeHTML(safeUrl)}" target="_blank" rel="noreferrer">${escapeHTML(safeUrl)}</a></p>` : ''}${f.page_description ? `<p class="admin-field">${escapeHTML(f.page_description)}</p>` : ''}${f.analysis ? `<details><summary>查看自动识别结果</summary><pre>${escapeHTML(f.analysis)}</pre></details>` : f.notes ? `<p class="admin-field">${escapeHTML(f.notes)}</p>` : ''}</article>`;
      }).join('');
      const columns = data.columns.map((c) => `<article class="admin-record"><span class="type-pill ${escapeHTML(c.column_type)}">${escapeHTML(labels[c.column_type] || c.column_type)}</span><h4>${escapeHTML(c.name)}</h4><p class="admin-field">创作者：${escapeHTML(profileMap.get(Number(c.profile_id)) || '未知')}</p><p class="admin-field">${escapeHTML([c.goal, c.format, c.cadence, c.hypothesis].filter(Boolean).join(' · ') || '暂无补充信息')}</p></article>`).join('');
      const topics = data.topics.map((t) => {
        const scripts = scriptsByTopic.get(Number(t.id)) || [];
        return `<article class="admin-record"><span class="type-pill">${escapeHTML(columnMap.get(Number(t.column_id)) || '未命名栏目')}</span><h4>${escapeHTML(t.title)}</h4>${t.audience_need ? `<p class="admin-field"><b>受众需求</b>${escapeHTML(t.audience_need)}</p>` : ''}${t.core_angle ? `<p class="admin-field"><b>核心角度</b>${escapeHTML(t.core_angle)}</p>` : ''}${t.hook ? `<p class="admin-field"><b>开场钩子</b>${escapeHTML(t.hook)}</p>` : ''}${scripts.map((s) => `<details class="admin-script"><summary>脚本：${escapeHTML(s.title)}</summary><pre>${escapeHTML(s.content)}</pre></details>`).join('')}</article>`;
      }).join('');
      const accountName = data.user.beagle_name || (data.user.beagle_userid ? `Beagle ${data.user.beagle_userid.slice(0, 8)}` : data.user.username);
      detail.innerHTML = `<div class="admin-detail-heading"><div><p class="eyebrow">USER WORKSPACE</p><h2>${escapeHTML(accountName)}</h2><p>注册时间：${escapeHTML(data.user.created_at)}${data.user.beagle_userid ? ` · Beagle 身份 ${escapeHTML(data.user.beagle_userid)}` : ' · 旧版账号'}</p>${data.user.beagle_address ? `<p>Carrier 地址：${escapeHTML(data.user.beagle_address)}</p>` : ''}</div><span class="avatar admin-big-avatar">${escapeHTML(accountName.slice(0, 1).toUpperCase())}</span></div>
        <div class="admin-stats"><div><strong>${data.profiles.length}</strong><span>画像</span></div><div><strong>${data.favorites.length}</strong><span>收藏博主</span></div><div><strong>${data.columns.length}</strong><span>栏目</span></div><div><strong>${data.topics.length}</strong><span>选题</span></div><div><strong>${data.scripts.length}</strong><span>脚本</span></div></div>
        ${section('创作者画像', data.profiles.length, profiles)}${section('收藏的博主', data.favorites.length, favorites)}${section('栏目规划', data.columns.length, columns)}${section('选题与脚本', data.topics.length, topics)}`;
    } catch (error) {
      detail.innerHTML = `<div class="admin-empty"><h2>无法读取用户资料</h2><p>${escapeHTML(error.message)}</p></div>`;
    }
  }

  document.querySelectorAll('.admin-user').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.admin-user').forEach((item) => item.classList.toggle('active', item === button));
      showUser(button.dataset.userId);
    });
  });
})();
