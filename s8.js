/** 刷新持久化状态文案与按钮显隐 */
function refreshPersistStatus(){
  var text = document.getElementById('s-persist-text');
  var btn = document.getElementById('s-persist-btn');
  if(!text) return;
  getPersistedStatus().then(function(status){
    if(status === null){
      text.textContent = '当前浏览器不支持该能力，建议定期导出备份';
      if(btn) btn.style.display = 'none';
    }else if(status){
      text.textContent = '已开启，浏览器不会在存储紧张时自动清除本站数据';
      if(btn) btn.style.display = 'none';
    }else{
      text.textContent = '未开启，数据可能在浏览器存储紧张时被自动清除';
      if(btn) btn.style.display = '';
    }
  });
}

/** 导出备份：照片转 base64 后打包下载 */
function exportBackup(){
  if(!state.items.length){ toast('衣橱为空，无需备份'); return; }
  buildBackupPayload().then(function(payload){
    var blob = new Blob([JSON.stringify(payload, null, 1)], {type:'application/json'});
    downloadBlob('衣橱备份-' + toDateStr(new Date()).replace(/-/g,'') + '.json', blob);
    toast('备份已导出');
  }).catch(function(err){ toast('导出失败：' + err.message, true); });
}

/** 组装备份负载（串行处理，避免一次性占用过多内存） */
function buildBackupPayload(){
  var serialized = [];
  var chain = Promise.resolve();
  state.items.forEach(function(it){
    chain = chain.then(function(){ return serializeItem(it); }).then(function(rec){
      serialized.push(rec);
    });
  });
  return chain.then(function(){
    return {dataVersion: DATA_VERSION, exportedAt: new Date().toISOString(), clothing: serialized};
  });
}

/** 单条服装序列化：Blob 照片 → base64 */
function serializeItem(it){
  var copy = Object.assign({}, it);
  copy.photos = {};
  var chain = Promise.resolve();
  ['front','back'].forEach(function(side){
    if(it.photos && it.photos[side]){
      chain = chain.then(function(){
        return Promise.all([
          blobToBase64(it.photos[side].full),
          blobToBase64(it.photos[side].thumb)
        ]).then(function(results){
          copy.photos[side] = {full: results[0], thumb: results[1]};
        });
      });
    }
  });
  return chain.then(function(){ return copy; });
}

/**
 * 导入备份：校验 → 确认 → 自动备份当前 → 覆盖写入
 * @param {File} file 用户选择的 JSON 备份文件
 */
function importBackup(file){
  var reader = new FileReader();
  reader.onload = function(){
    var data;
    try { data = JSON.parse(reader.result); }
    catch(e){ toast('文件解析失败，请选择有效备份文件', true); return; }
    if(!data || !Array.isArray(data.clothing)){ toast('备份内容不完整', true); return; }
    if(data.dataVersion !== DATA_VERSION){ toast('备份数据版本不兼容（当前版本 ' + DATA_VERSION + '）', true); return; }
    confirmModal({
      title:'导入备份',
      message:'当前衣橱数据将被覆盖。\n导入前会先自动导出一份当前数据的备份。',
      confirmText:'确认导入'
    }).then(function(ok){
      if(!ok) return;
      // 第一步：自动备份当前数据
      var preStep = state.items.length ? buildBackupPayload().then(function(p){
        var blob = new Blob([JSON.stringify(p, null, 1)], {type:'application/json'});
        downloadBlob('导入前自动备份-' + toDateStr(new Date()).replace(/-/g,'') + '.json', blob);
      }) : Promise.resolve();
      preStep.then(function(){
        return dbClear('clothing');
      }).then(function(){
        // 第二步：逐条还原并写入
        var chain = Promise.resolve();
        data.clothing.forEach(function(d){
          chain = chain.then(function(){ return deserializeItem(d); }).then(function(rec){
            return dbPut('clothing', rec);
          });
        });
        return chain;
      }).then(function(){
        return loadState();
      }).then(function(){
        toast('备份已导入，共 ' + data.clothing.length + ' 件');
        router();
      }).catch(function(err){
        toast('导入失败：' + (err.message || err), true);
      });
    });
  };
  reader.onerror = function(){ toast('文件读取失败', true); };
  reader.readAsText(file);
}

/** 备份记录反序列化：base64 → Blob，并校验必填字段 */
function deserializeItem(d){
  if(!d || !d.id || CATEGORIES.indexOf(d.category) === -1 || !d.name){
    return Promise.reject(new Error('存在字段缺失或品类无效的记录，已中止导入'));
  }
  var photos = {};
  ['front','back'].forEach(function(side){
    if(d.photos && d.photos[side]){
      photos[side] = {
        full: base64ToBlob(d.photos[side].full),
        thumb: base64ToBlob(d.photos[side].thumb)
      };
    }
  });
  d.photos = photos;
  return Promise.resolve(d);
}

/** 清空全部数据：两次确认后执行 */
function clearAll(){
  confirmModal({
    title:'清空全部数据',
    message:'将删除衣橱中的全部服装记录与照片，操作不可恢复。建议先导出备份。',
    confirmText:'我已备份，继续', danger:true
  }).then(function(ok){
    if(!ok) return;
    confirmModal({
      title:'再次确认', message:'真的要清空全部数据吗？',
      confirmText:'确认清空', danger:true
    }).then(function(ok2){
      if(!ok2) return;
      dbClear('clothing').then(function(){ return loadState(); }).then(function(){
        toast('已清空全部数据');
        router();
      });
    });
  });
}

/* ===== 模块 12：本地规则搭配引擎（纯逻辑，不碰 DOM） =====
 * 对应产品方案 5.1–5.5：槽位模型 → 硬条件过滤 → 五维打分 → Top3 方案 → 更换/冲突
 */

// 画布槽位顺序（自上而下）与中文名称
var SLOT_ORDER = ['scarf','top','outer','bottom','footwear','bag','hat'];
var SLOT_LABEL = {top:'内搭',bottom:'下装',outer:'外套',footwear:'鞋履',bag:'包',scarf:'围巾',hat:'帽子'};
// 每个槽位允许放入的品类
var SLOT_CATEGORIES = {
  top:['内搭'], bottom:['裤装','裙装'], outer:['外套'],
  footwear:['鞋履'], bag:['包'], scarf:['围巾'], hat:['帽子']
};
// 画布示意布局：相对画布的矩形（x/y/w/h 均为百分比，方案 3.2）
var SLOT_LAYOUT = {
  scarf:   {x:37,y:2,w:26,h:13},
  hat:     {x:70,y:2,w:27,h:13},
  top:     {x:3,y:22,w:28,h:34},
  outer:   {x:35,y:17,w:30,h:40},
  bottom:  {x:35,y:55,w:30,h:27},
  footwear:{x:35,y:83,w:30,h:15},
  bag:     {x:69,y:24,w:28,h:34}
};

// 中性色（黑白灰）与任何颜色百搭
var NEUTRAL_COLOR_NAMES = ['黑','白','灰'];
// 预设色名 → 色相角度（0–360），中性色不在表中
var COLOR_HUE_MAP = {
  '红':0,'粉':350,'橙':30,'卡其':45,'黄':55,'棕':25,
  '军绿':95,'绿':130,'藏蓝':215,'蓝':210,'紫':275
};

/**
 * 两个日期字符串相差天数（B - A），按本地零点计算
 * @param {string} dateStrA
 * @param {string} dateStrB
 * @returns {number}
 */
function daysBetween(dateStrA, dateStrB){
  var da = new Date(dateStrA + 'T00:00:00').getTime();
  var db = new Date(dateStrB + 'T00:00:00').getTime();
  return Math.round((db - da) / 86400000);
}

/**
 * 统计某单品在参考日期前 days 天窗口内的穿着次数（含参考当天）
 * @param {Array} wearLogs 穿搭记录
 * @param {string} clothingId
 * @param {number} days 窗口天数（如 30）
 * @param {string} refDateStr 参考日期，默认今天
 * @returns {number}
 */