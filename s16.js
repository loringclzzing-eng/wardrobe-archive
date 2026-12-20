/* ===== 模块 17：视觉评价（画布 PNG / 真人试穿照 → 多模态模型） ===== */

/**
 * 图片 token 估算（官方口径：宽×高÷784，单图封顶 1312）
 * @returns {number}
 */
function estimateImageTokens(w, h){
  return Math.min(Math.round(w * h / 784), 1312);
}

/**
 * 多模态 chat 调用：文本 + 图片（OpenAI 兼容 image_url 格式）
 * @param {Object} cfg 完整配置（取 vision 字段）
 * @param {string} promptText 评价任务提示
 * @param {string} dataUrl 图片 data URL
 * @returns {Promise<string>} 评价文本
 */
function callVisionChat(cfg, promptText, dataUrl){
  var url = cfg.visionBaseURL.replace(/\/+$/, '') + '/chat/completions';
  var headers = {'Content-Type':'application/json'};
  if(cfg.visionApiKey) headers['Authorization'] = 'Bearer ' + cfg.visionApiKey;
  var body = {
    model:cfg.visionModel,
    temperature:0.5,
    messages:[{
      role:'user',
      content:[
        {type:'text', text:promptText},
        {type:'image_url', image_url:{url:dataUrl}}
      ]
    }]
  };
  return fetchWithTimeout(url, {
    method:'POST', headers:headers, body:JSON.stringify(body)
  }, cfg.timeoutMs).then(function(res){
    if(!res.ok){
      return res.text().then(function(t){
        throw new Error('接口返回 ' + res.status + '：' + t.slice(0, 160));
      });
    }
    return res.json();
  }).then(function(data){
    var msg = data.choices && data.choices[0] && data.choices[0].message;
    if(!msg || !msg.content) throw new Error('返回结构缺少内容');
    return msg.content;
  });
}

// 画布评价提示：明确图片是单品拼图，约束输出结构
var CANVAS_PROMPT =
  '这是一张服装搭配画布，每个白色卡片是一件单品，按穿着位置摆放（围巾、帽子、内搭、外套、下装、鞋履、包）。\n' +
  '请以专业服装搭配师视角评价：1) 颜色搭配与层次；2) 风格统一性；3) 场合适配；4) 具体可执行的改进建议（指明该换哪件、换成什么方向）。\n' +
  '要求：分点输出，先给总体结论（好 / 一般 / 需调整），再给建议；只基于图片可见内容，不要编造品牌。';

// 真人试穿照提示：可评价版型与比例，措辞得体
var TRYON_PROMPT =
  '这是用户本人的真实试穿照片。请以专业搭配师视角评价：1) 整体搭配效果与颜色层次；2) 版型与身材比例呈现；3) 场合适配；4) 具体改进建议。\n' +
  '要求：分点输出，先肯定优点再给建议，措辞得体，避免对外貌作无关评价。';

/** 评价当前画布：合成 → dataURL → 确认 → 调用 */
function onEvaluateCanvas(){
  var plan = styleState.plans[styleState.planIndex];
  if(!hasAnyItem(plan)){ toast('请先生成搭配', true); return; }
  var cfg = migrateAiConfig(state.settings.aiConfig);
  if(!cfg.visionBaseURL || !cfg.visionModel){
    toast('请先在设置中配置视觉模型', true); return;
  }
  composePlanCanvas(plan, styleState.planIndex, styleState.req)
    .then(function(canvas){
      return new Promise(function(r){ canvas.toBlob(r, 'image/jpeg', 0.9); })
        .then(function(blob){
          return blobToBase64(blob).then(function(dataUrl){
            return {dataUrl:dataUrl, w:canvas.width, h:canvas.height, tryOn:false};
          });
        });
    })
    .then(function(opt){
      confirmVisionCall(cfg, opt, CANVAS_PROMPT);
    })
    .catch(function(e){ toast('画布合成失败：' + (e.message || e), true); });
}

/** 评价真人试穿照：选图 → 压缩到长边 1000 → dataURL → 确认 → 调用 */
function onEvaluateTryOn(){
  var cfg = migrateAiConfig(state.settings.aiConfig);
  if(!cfg.visionBaseURL || !cfg.visionModel){
    toast('请先在设置中配置视觉模型', true); return;
  }
  var picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = 'image/*';
  picker.addEventListener('change', function(){
    var file = picker.files[0];
    if(!file) return;
    compressImage(file, 1000).then(function(blob){
      return loadImageFromBlob(blob).then(function(img){
        return blobToBase64(blob).then(function(dataUrl){
          return {dataUrl:dataUrl, w:img.naturalWidth, h:img.naturalHeight, tryOn:true};
        });
      });
    }).then(function(opt){
      confirmVisionCall(cfg, opt, TRYON_PROMPT);
    }).catch(function(e){
      toast('图片处理失败：' + (e.message || e), true);
    });
  });
  picker.click();
}

/** 调用前确认：显示图片尺寸与预估 token，本地/云端分别提示 */
function confirmVisionCall(cfg, opt, prompt){
  var imgTokens = estimateImageTokens(opt.w, opt.h);
  var isLocal = /127\.0\.0\.1|localhost/.test(cfg.visionBaseURL);
  var msg = (isLocal ? '本地视觉模型，不产生云端费用。\n'
                     : '云端调用，图片将发送至服务商。\n') +
    '图片尺寸 ' + opt.w + '×' + opt.h + '，图片预估约 ' + imgTokens +
    ' token，确认调用？';
  confirmModal({
    title:opt.tryOn ? 'AI 评价试穿照' : 'AI 评价当前搭配',
    message:msg, confirmText:'确认调用'
  }).then(function(ok){
    if(!ok) return;
    toast('视觉模型分析中…');
    callVisionChat(cfg, prompt, opt.dataUrl).then(function(text){
      showVisionResult(text);
    }).catch(function(e){
      toast('视觉评价失败：' + (e.message || e), true);
    });
  });
}

/** 展示评价结果：按换行保留排版，长文本可滚动 */
function showVisionResult(text){
  var root = document.getElementById('modal-root');
  var mask = document.createElement('div');
  mask.className = 'picker-mask';
  var paragraphs = esc(text).split('\n').map(function(line){
    return '<p style="margin-bottom:8px;font-size:13.5px;line-height:1.65">' +
      (line || '&nbsp;') + '</p>';
  }).join('');
  mask.innerHTML =
    '<div class="picker" role="dialog" aria-modal="true">' +
      '<div class="picker-head"><span class="picker-title">AI 搭配评价</span>' +
        '<button type="button" class="picker-close" data-picker-close>' +
          icon('close') + '</button>' +
      '</div><div>' + paragraphs + '</div>' +
    '</div>';
  mask.addEventListener('click', function(e){
    if(e.target === mask || e.target.closest('[data-picker-close]')) mask.remove();
  });
  root.appendChild(mask);
}

/* ===== 模块 18：AI 生图（文生图 → 上身效果图，按张计费） ===== */

/** 竖版全身图尺寸（总像素在方舟允许范围内，可按服务商能力调整） */
var LOOK_IMAGE_SIZE = '1024x1280';

/**
 * 根据方案单品标签构建文生图提示词
 * 只传文字描述（颜色/材质/品类），不传真实单品图
 * @returns {string}
 */
function buildImagePrompt(plan, req){
  var pieces = [];
  SLOT_ORDER.forEach(function(slot){
    var it = plan.slots[slot];
    if(!it) return;
    var desc = SLOT_LABEL[slot] + '：';
    if(it.color) desc += it.color + '色';
    if(it.material) desc += it.material + '材质';
    desc += '（' + it.name + '）';
    pieces.push(desc);
  });
  var lines = [
    '真人全身穿搭摄影，一位年轻男性模特自然站立，完整展示从头到脚的搭配。',
    '穿着：' + pieces.join('；') + '。'
  ];
  if(req.occasion) lines.push('场合：' + req.occasion + '。');
  if(req.season) lines.push('季节：' + req.season + '。');
  if(req.styleNote) lines.push('风格要求：' + req.styleNote + '。');
  lines.push('真实面料质感，层次清楚，简洁干净的浅色背景，柔和自然光，时尚杂志写真风格，高清细节。');
  return lines.join('\n');
}
