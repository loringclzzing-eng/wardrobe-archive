/** 单条属性行 */
function attrRow(label, valueHtml){
  return '<div class="attr-row"><dt>' + esc(label) + '</dt><dd>' + valueHtml + '</dd></div>';
}

/** 内联标签（属性区） */
function tagInline(text){
  return '<span class="tag-inline">' + esc(text) + '</span>';
}

/** 绑定详情页事件：正背面切换、状态循环、删除确认 */
function bindDetailEvents(it, currentSide){
  var photos = it.photos || {};
  var viewBack = document.getElementById('view-back');
  if(viewBack){
    viewBack.addEventListener('click', function(){
      document.getElementById('detail-img').src = urlFor(photos.back.full);
      document.getElementById('detail-img').alt = it.name + '背面图';
    });
    document.getElementById('view-front').addEventListener('click', function(){
      document.getElementById('detail-img').src = urlFor(photos.front.full);
      document.getElementById('detail-img').alt = it.name + '正面图';
    });
  }
  // 状态循环：保存后重渲染详情
  document.getElementById('status-cycle').addEventListener('click', function(){
    it.status = nextStatus(it.status);
    it.updatedAt = new Date().toISOString();
    dbPut('clothing', it).then(function(){
      toast('已标记为' + it.status);
      renderDetail(it.id);
    });
  });
  // 删除：二次确认后从库中移除并返回列表
  document.getElementById('delete-btn').addEventListener('click', function(){
    confirmModal({
      title:'删除服装',
      message:'确认删除「' + it.name + '」吗？删除后该记录将无法恢复（建议先在设置中导出备份）。',
      confirmText:'确认删除', danger:true
    }).then(function(ok){
      if(!ok) return;
      dbDelete('clothing', it.id).then(function(){
        return loadState();
      }).then(function(){
        toast('已删除');
        location.hash = '#/wardrobe';
      });
    });
  });
}

/* ===== 模块 9：录入 / 编辑表单视图 ===== */

/** 新建服装的空白记录（含默认值） */
function blankItem(){
  return {
    id: uid('c'),
    category:'内搭', name:'', subCategory:'',
    photos:null, color:'',
    seasons:[], occasions:[], styleTags:[],
    material:'', size:'', purchaseDate:'', cost:null,
    condition:'良好', problemNote:'', favorite:3,
    status:'在橱', aiTags:[]
  };
}

/**
 * 表单校验（纯函数，便于单元测试）
 * @param {Object} draft 表单数据
 * @param {boolean} hasFront 是否存在正面照片
 * @returns {string[]} 错误信息数组，空数组表示通过
 */
function validateDraft(draft, hasFront){
  var errors = [];
  if(!draft.name || !String(draft.name).trim()) errors.push('请填写服装名称');
  if(!hasFront) errors.push('请添加正面照片');
  if(draft.cost !== '' && draft.cost !== null && draft.cost !== undefined){
    var costNum = Number(draft.cost);
    if(isNaN(costNum) || costNum < 0) errors.push('购入成本需为不小于 0 的数字');
  }
  return errors;
}

/**
 * 渲染表单
 * @param {string|null} editId 编辑时传服装 ID；新增时为 null
 */
function renderForm(editId){
  var isEdit = !!editId;
  var app = document.getElementById('app');
  var work = isEdit ? dbGet('clothing', editId) : Promise.resolve(null);
  work.then(function(existing){
    if(isEdit && !existing){
      app.innerHTML = '<div class="empty"><div class="empty-mark">' + icon('hanger') +
        '</div><h3>未找到该服装</h3><a class="btn btn-primary" href="#/wardrobe">返回衣橱</a></div>';
      return;
    }
    // 表单工作副本：标量字段复制，照片 Blob 直接引用原对象
    var draft = existing ? Object.assign({}, existing) : blankItem();
    var originPhotos = existing && existing.photos ?
      {front: existing.photos.front || null, back: existing.photos.back || null} :
      {front:null, back:null};
    // 本次会话照片操作：undefined=未操作；对象=新照片；false=移除
    var pending = {front:undefined, back:undefined};

    /** 解析某一侧最终照片：优先本次操作，否则沿用原照片 */
    function resolvePhoto(side){
      if(pending[side] === false) return null;
      if(pending[side]) return pending[side];
      return originPhotos[side];
    }

    app.innerHTML =
      '<div class="form-layout">' +
        '<div class="back-row"><a class="btn btn-sm btn-outline" href="' +
          (isEdit ? '#/item/' + esc(draft.id) : '#/wardrobe') + '">' + icon('back') + '返回</a></div>' +
        '<div class="card" style="padding:16px">' +
          '<div class="section-title">照片（正面必填）</div>' +
          '<div class="photo-grid">' +
            photoSlotHtml('front','正面照片', resolvePhoto('front')) +
            photoSlotHtml('back','背面照片（可选）', resolvePhoto('back')) +
          '</div>' +
          '<div class="section-title">基础信息</div>' +
          '<div class="field"><label class="field-label" for="f-category">品类<span class="req">*</span></label>' +
            '<select class="select" id="f-category">' +
              CATEGORIES.map(function(c){
                return '<option value="' + esc(c) + '"' + (c===draft.category?' selected':'') + '>' + esc(c) + '</option>';
              }).join('') + '</select></div>' +
          '<div class="field"><label class="field-label" for="f-name">名称<span class="req">*</span></label>' +
            '<input class="input" id="f-name" value="' + esc(draft.name) + '" placeholder="如：黑色机能冲锋衣" maxlength="40"></div>' +
          '<div class="field"><label class="field-label" for="f-sub">子类 / 款型</label>' +
            '<input class="input" id="f-sub" value="' + esc(draft.subCategory) + '" placeholder="如：卫衣、夹克、牛仔裤" maxlength="20"></div>' +
          '<div class="field"><label class="field-label">主色</label>' +
            '<div class="color-grid" id="f-color-grid">' +
              COLOR_PRESETS.map(function(c){
                return '<button type="button" class="color-dot" data-color="' + esc(c.hex) +
                  '" title="' + esc(c.name) + '" style="background:' + esc(c.hex) + '"></button>';
              }).join('') + '</div>' +
            '<div class="color-custom"><span>自定义色值</span>' +
              '<input type="color" id="f-custom-color" value="' + esc(draft.color || '#2F4A6E') + '"></div></div>' +
          '<div class="section-title">适用范围（可多选，留空表示不限）</div>' +
          '<div class="field"><label class="field-label">季节</label>' +
            multiChipHtml('seasons', SEASONS, draft.seasons) + '</div>' +
          '<div class="field"><label class="field-label">场合</label>' +
            multiChipHtml('occasions', OCCASIONS, draft.occasions) + '</div>' +
          '<div class="field"><label class="field-label">风格标签</label>' +
            multiChipHtml('stylePresets', STYLE_PRESETS,
              draft.styleTags.filter(function(t){ return STYLE_PRESETS.indexOf(t) !== -1; })) +
            '<div id="f-custom-tags" style="margin-top:7px">' + customTagsHtml(draft) + '</div>' +
            '<div class="sort-inline" style="margin-top:8px">' +
              '<input class="input" id="f-tag-input" placeholder="输入自定义标签后回车" style="font-size:15px;min-height:42px">' +
              '<button type="button" class="btn btn-ghost btn-sm" id="f-add-tag">添加</button>' +
            '</div></div>' +
          '<div class="section-title">规格与购入信息（可选）</div>' +
          '<div class="form-grid-2">' +
            '<div class="field"><label class="field-label" for="f-material">材质</label>' +
              '<input class="input" id="f-material" value="' + esc(draft.material) + '" maxlength="30"></div>' +
            '<div class="field"><label class="field-label" for="f-size">尺码</label>' +
              '<input class="input" id="f-size" value="' + esc(draft.size) + '" maxlength="10"></div>' +
          '</div>' +
          '<div class="form-grid-2" style="margin-top:14px">' +
            '<div class="field"><label class="field-label" for="f-date">购入日期</label>' +
              '<input class="input" type="date" id="f-date" value="' + esc(draft.purchaseDate) + '"></div>' +
            '<div class="field"><label class="field-label" for="f-cost">购入成本（元）</label>' +
              '<input class="input" type="number" id="f-cost" min="0" step="0.01" value="' +
                (draft.cost === null ? '' : esc(draft.cost)) + '" inputmode="decimal"></div>' +
          '</div>' +
          '<div class="section-title">成色与评价</div>' +
          '<div class="form-grid-2">' +
            '<div class="field"><label class="field-label" for="f-condition">成色</label>' +
              '<select class="select" id="f-condition">' +
                CONDITIONS.map(function(c){
                  return '<option' + (c===draft.condition?' selected':'') + '>' + esc(c) + '</option>';
                }).join('') + '</select></div>' +
            '<div class="field"><label class="field-label" for="f-status">状态</label>' +
              '<select class="select" id="f-status">' +
                STATUSES.map(function(c){
                  return '<option' + (c===draft.status?' selected':'') + '>' + esc(c) + '</option>';
                }).join('') + '</select></div>' +
          '</div>' +
          '<div class="field" style="margin-top:14px"><label class="field-label">喜爱度</label>' +
            '<div class="star-row" id="f-star-row">' + starButtonsHtml(draft.favorite) + '</div></div>' +
          '<div class="field"><label class="field-label" for="f-problem">问题备注</label>' +
            '<textarea class="textarea" id="f-problem" maxlength="200" placeholder="污渍、起球、破损、变形等，没有则留空">' +
              esc(draft.problemNote) + '</textarea></div>' +
        '</div>' +
        '<div style="margin-top:16px;display:flex;gap:10px">' +
          '<button type="button" class="btn btn-primary" style="flex:1" id="f-save">保存</button>' +
          '<a class="btn btn-outline" href="' + (isEdit ? '#/item/' + esc(draft.id) : '#/wardrobe') + '">取消</a>' +
        '</div>' +
      '</div>';

    bindFormEvents();

    /* -- 表单事件：统一委托，局部更新不丢绑定 -- */
    function bindFormEvents(){
      var formEl = app.querySelector('.form-layout');

      // 文本/下拉类控件 change 与 input 同步到 draft
      formEl.addEventListener('change', function(e){
        var el = e.target;
        if(el.id === 'f-category') draft.category = el.value;
        else if(el.id === 'f-condition') draft.condition = el.value;
        else if(el.id === 'f-status') draft.status = el.value;
        else if(el.id === 'f-date') draft.purchaseDate = el.value;
        else if(el.id === 'f-custom-color'){
          draft.color = el.value;
          syncColorActive();
        }
        // 照片选择
        if(el.type === 'file' && el.files && el.files[0]){
          var side = el.closest('.photo-slot').getAttribute('data-photo-slot');
          processPhoto(el.files[0]).then(function(result){
            pending[side] = result;
            replacePhotoSlot(side);
          }).catch(function(err){ toast(err.message, true); });
        }
      });
      // 文本输入实时同步
      ['f-name','f-sub','f-material','f-size','f-cost','f-problem'].forEach(function(id){
        var input = document.getElementById(id);
        input.addEventListener('input', function(){
          var key = {
            'f-name':'name','f-sub':'subCategory','f-material':'material',
            'f-size':'size','f-cost':'cost','f-problem':'problemNote'
          }[id];
          draft[key] = input.value;
        });
      });

      // 点击事件委托：照片移除、多选 chips、颜色、星级、自定义标签
      formEl.addEventListener('click', function(e){
        var removeBtn = e.target.closest('[data-remove-photo]');
        if(removeBtn){
          var side = removeBtn.getAttribute('data-remove-photo');
          pending[side] = false;
          replacePhotoSlot(side);
          return;
        }
        var chip = e.target.closest('[data-chip-label]');
        if(chip){
          var group = chip.closest('[data-multi-group]').getAttribute('data-multi-group');
          var label = chip.getAttribute('data-chip-label');
          var targetArr = group === 'seasons' ? draft.seasons
            : group === 'occasions' ? draft.occasions : draft.styleTags;
          var pos = targetArr.indexOf(label);
          if(pos === -1) targetArr.push(label); else targetArr.splice(pos,1);
          chip.classList.toggle('active');
          if(group === 'stylePresets') document.getElementById('f-custom-tags').innerHTML = customTagsHtml(draft);
          return;
        }
        var colorDot = e.target.closest('.color-dot');
        if(colorDot){
          draft.color = colorDot.getAttribute('data-color');
          syncColorActive();
          return;
        }
        var star = e.target.closest('[data-star]');
        if(star){
          draft.favorite = Number(star.getAttribute('data-star'));
          document.getElementById('f-star-row').innerHTML = starButtonsHtml(draft.favorite);
          return;
        }
        var tagRemove = e.target.closest('[data-remove-custom-tag]');
        if(tagRemove){
          var t = tagRemove.getAttribute('data-remove-custom-tag');
          var idx = draft.styleTags.indexOf(t);
          if(idx !== -1) draft.styleTags.splice(idx,1);
          document.getElementById('f-custom-tags').innerHTML = customTagsHtml(draft);
          return;
        }
        if(e.target.closest('#f-add-tag')) addCustomTag();
      });
      // 自定义标签：回车添加
      document.getElementById('f-tag-input').addEventListener('keydown', function(e){
        if(e.key === 'Enter'){ e.preventDefault(); addCustomTag(); }
      });
      // 保存
      document.getElementById('f-save').addEventListener('click', saveDraft);
    }

    /** 添加自定义风格标签（去重、限长） */
    function addCustomTag(){
      var input = document.getElementById('f-tag-input');
      var t = input.value.trim();
      if(!t) return;
      if(t.length > 10){ toast('单个标签不超过 10 个字', true); return; }
      if(draft.styleTags.indexOf(t) === -1){
        draft.styleTags.push(t);
        document.getElementById('f-custom-tags').innerHTML = customTagsHtml(draft);
      }
      input.value = '';
    }

    /** 替换单个照片槽位（保留事件委托） */
    function replacePhotoSlot(side){
      var slot = formSlot(side);
      slot.outerHTML = photoSlotHtml(side, side==='front'?'正面照片':'背面照片（可选）', resolvePhoto(side));
    }
    function formSlot(side){
      return document.querySelector('.photo-slot[data-photo-slot="' + side + '"]');
    }

    /** 同步颜色预设高亮 */
    function syncColorActive(){
      document.querySelectorAll('.color-dot').forEach(function(dot){
        dot.classList.toggle('active', dot.getAttribute('data-color') === draft.color);
      });
      var custom = document.getElementById('f-custom-color');
      if(/^#[0-9a-fA-F]{6}$/.test(draft.color)) custom.value = draft.color;
    }

    /** 保存：校验 → 组装记录 → 写库 → 刷新状态 → 进详情 */
    function saveDraft(){
      var front = resolvePhoto('front');
      var errors = validateDraft(draft, !!front);
      if(errors.length){ toast(errors[0], true); return; }
      var back = resolvePhoto('back');
      var photos = {};
      if(front) photos.front = front;
      if(back) photos.back = back;
      var now = new Date().toISOString();
      var record = Object.assign({}, draft, {
        photos: photos,
        name: String(draft.name).trim(),
        cost: draft.cost === '' ? null : Number(draft.cost),
        updatedAt: now,
        createdAt: existing ? existing.createdAt : now
      });
      dbPut('clothing', record).then(function(){
        return loadState();
      }).then(function(){
        toast(isEdit ? '已保存修改' : '已加入衣橱');
        location.hash = '#/item/' + record.id;
      }).catch(function(err){
        toast('保存失败：' + (err.message || err), true);
      });
    }
  }).catch(function(err){
    toast('表单加载失败：' + (err.message || err), true);
  });
}
