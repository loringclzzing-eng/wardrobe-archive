/** 照片槽位 HTML */
function photoSlotHtml(side, label, photo){
  if(photo){
    return '<div class="photo-slot" data-photo-slot="' + side + '">' +
      '<img src="' + urlFor(photo.full) + '" alt="' + esc(label) + '">' +
      '<button type="button" class="photo-remove" data-remove-photo="' + side + '" aria-label="移除照片">' + icon('close') + '</button>' +
    '</div>';
  }
  return '<div class="photo-slot" data-photo-slot="' + side + '">' +
    '<input type="file" accept="image/*" capture="environment" aria-label="' + esc(label) + '">' +
    '<div class="photo-hint">' + icon('camera') + '<div>' + esc(label) + '</div>' +
    '<div style="font-weight:400;color:var(--faint);margin-top:2px">点击拍照或选择图片</div></div>' +
  '</div>';
}

/** 多选 chip 组 HTML */
function multiChipHtml(groupName, labels, selected){
  return '<div class="chip-row" data-multi-group="' + esc(groupName) + '">' +
    labels.map(function(label){
      return '<button type="button" class="chip chip-mini' +
        (selected.indexOf(label) !== -1 ? ' active' : '') +
        '" data-chip-label="' + esc(label) + '">' + esc(label) + '</button>';
    }).join('') + '</div>';
}

/** 自定义风格标签 HTML（可移除） */
function customTagsHtml(draft){
  var custom = draft.styleTags.filter(function(t){ return STYLE_PRESETS.indexOf(t) === -1; });
  return custom.map(function(t){
    return '<span class="tag-inline" style="padding-right:6px">' + esc(t) +
      '<button type="button" style="display:inline-grid;vertical-align:middle;margin-left:4px" data-remove-custom-tag="' +
      esc(t) + '" aria-label="移除标签">' + icon('close') + '</button></span>';
  }).join('');
}

/** 星级按钮 HTML */
function starButtonsHtml(favorite){
  return [1,2,3,4,5].map(function(n){
    return '<button type="button" class="star-btn' + (n <= favorite ? ' on' : '') +
      '" data-star="' + n + '" aria-label="' + n + '分">' +
      '<svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9 2.9-6z"/></svg>' +
    '</button>';
  }).join('');
}

/* ===== 模块 10：设置视图（持久化 / 备份 / 导入 / 清空） ===== */

/**
 * 申请浏览器持久化存储（Storage Persistence）
 * 已持久化则直接返回；否则调用 persist 请求授权，降低数据被自动清除概率
 * @returns {Promise<boolean>} 最终是否处于持久化状态；不支持时返回 false
 */
function requestPersistence(){
  if(!navigator.storage || typeof navigator.storage.persist !== 'function'){
    return Promise.resolve(false);
  }
  return navigator.storage.persisted().then(function(persisted){
    if(persisted) return true;
    return navigator.storage.persist();
  }).then(function(granted){
    return !!granted;
  }).catch(function(){
    return false;
  });
}

/**
 * 查询当前持久化状态
 * @returns {Promise<boolean|null>} true/false；浏览器不支持该能力时返回 null
 */
function getPersistedStatus(){
  if(!navigator.storage || typeof navigator.storage.persisted !== 'function'){
    return Promise.resolve(null);
  }
  return navigator.storage.persisted().then(function(v){
    return !!v;
  }).catch(function(){ return null; });
}

/** 渲染设置页 */
function renderSettings(){
  var app = document.getElementById('app');
  var counts = {'在橱':0,'收纳':0,'退役':0};
  state.items.forEach(function(it){ counts[it.status] = (counts[it.status] || 0) + 1; });
  app.innerHTML =
    '<div class="settings-layout">' +
      '<div class="card settings-card">' +
        '<div class="stat-row">' +
          statCell(counts['在橱'],'在橱') + statCell(counts['收纳'],'收纳') + statCell(counts['退役'],'退役') +
        '</div>' +
      '</div>' +
      '<div class="section-title">存储状态</div>' +
      '<div class="card settings-card">' +
        '<div class="persist-row">' +
          '<div><div class="persist-title">持久化存储</div>' +
            '<div class="help-text" id="s-persist-text" style="margin-top:3px">正在检测…</div></div>' +
          '<button type="button" class="btn btn-sm btn-outline" id="s-persist-btn">申请开启</button>' +
        '</div>' +
      '</div>' +
      '<div class="section-title">模型与 AI（默认关闭，保存配置后启用）</div>' +
      '<div class="card" style="padding:15px" id="s-ai-card">' + aiConfigHtml() + '</div>' +
      '<div class="card" style="padding:15px;margin-top:10px" id="s-vision-card">' +
        visionConfigHtml() + '</div>' +
      '<div class="card" style="padding:15px;margin-top:10px" id="s-image-card">' +
        imageConfigHtml() + '</div>' +
      '<div class="section-title">备份与恢复</div>' +
      '<div class="card" style="padding:15px">' +
        '<div class="note-box" style="margin-bottom:13px">备份文件包含全部服装记录与照片，可单独保存到电脑、网盘或 U 盘。\n数据丢失或更换设备时，选择备份文件即可恢复；导入前会自动先备份当前数据。</div>' +
        '<div class="backup-actions">' +
          '<button type="button" class="btn btn-primary" id="s-export">' + icon('download') + '导出备份</button>' +
          '<button type="button" class="btn btn-outline" id="s-import">' + icon('upload') + '恢复数据</button>' +
        '</div>' +
        '<input type="file" id="s-import-file" accept="application/json,.json" style="display:none">' +
      '</div>' +
      '<div class="section-title">危险操作</div>' +
      '<div class="card settings-list">' +
        '<button type="button" class="btn" style="color:var(--danger)" id="s-clear">' + icon('trash') + '清空全部数据</button>' +
      '</div>' +
      '<div class="section-title">存储与隐私说明</div>' +
      '<div class="note-box">所有数据与照片仅保存在本机浏览器（IndexedDB），不上传服务器；模型功能关闭时不发起任何网络请求。\n手动清除浏览器站点数据仍会删除记录，请妥善保管备份文件。\n如本地打开异常，可用 python3 -m http.server 启动后访问。</div>' +
      '<div class="section-title">关于</div>' +
      '<div class="note-box">衣橱档案 M2（搭配与穿搭记录）· 数据版本 ' + DATA_VERSION +
        '\n统计与退役建议（M3）、视觉评价与 AI 生图将在后续开放。</div>' +
    '</div>';
  bindSettingsEvents();
  refreshPersistStatus();
}

/** 模型配置卡片 HTML（文本推荐：服务商 / 地址 / 模型 / Key / 超时） */
function aiConfigHtml(){
  var cfg = migrateAiConfig(state.settings.aiConfig);
  var providerChips = Object.keys(TEXT_PROVIDER_PRESETS).map(function(key){
    var p = TEXT_PROVIDER_PRESETS[key];
    return '<button type="button" class="chip chip-mini ai-provider' +
      (cfg.textProvider === key ? ' active' : '') +
      '" data-provider="' + key + '">' + esc(p.label) + '</button>';
  }).join('');
  return '<div class="field-label">文本搭配服务商</div>' +
    '<div class="chip-row" id="s-ai-providers">' + providerChips + '</div>' +
    '<div class="field-label">接口地址 BaseURL</div>' +
      '<input class="input" id="s-ai-baseurl" type="text" value="' + esc(cfg.baseURL) +
        '" autocapitalize="off" spellcheck="false">' +
    '<div class="field-label">模型名 Model</div>' +
      '<input class="input" id="s-ai-model" type="text" value="' + esc(cfg.model) +
        '" autocapitalize="off" spellcheck="false">' +
    '<div class="field-label">API Key（仅存本机；本地模型可留空）</div>' +
      '<input class="input" id="s-ai-key" type="password" value="' + esc(cfg.apiKey) +
        '" autocapitalize="off" spellcheck="false">' +
    '<div class="field-label">超时（毫秒）</div>' +
      '<input class="input" id="s-ai-timeout" type="number" min="2000" step="1000" value="' + cfg.timeoutMs + '">' +
    '<button type="button" class="btn btn-primary btn-block" style="margin-top:14px" id="s-ai-save">保存模型配置</button>' +
    '<div class="note-box" style="margin-top:12px">云端模式：搭配标签会发送至服务商，图片默认不传。\n本地模式：Ollama 需设置 OLLAMA_ORIGINS 允许页面来源后重启；LM Studio 需勾选允许 CORS。\n豆包模型名需填写方舟「推理接入点」ID（ep- 开头）或对应模型 ID。</div>';
}
