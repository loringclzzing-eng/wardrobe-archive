/** 键名批量重命名（如把数字键加「星」后缀），不改变原值 */
function renameKeys(obj, fn){
  var out = {};
  Object.keys(obj).forEach(function(k){ out[fn(k)] = obj[k]; });
  return out;
}

/** 确认退役：软标记 status=退役，数据保留，可改回 */
function confirmRetire(id){
  var it = state.items.find(function(x){ return x.id === id; });
  if(!it) return;
  confirmModal({
    title:'确认退役',
    message:'将把「' + it.name + '」状态标记为「退役」，记录与照片保留不删除。\n可随时在编辑页改回「在橱」。',
    confirmText:'确认退役'
  }).then(function(ok){
    if(!ok) return;
    it.status = '退役';
    it.updatedAt = new Date().toISOString();
    dbPut('clothing', it).then(function(){
      return loadState();
    }).then(function(){
      toast('已标记退役');
      renderStats();
    }).catch(function(e){
      toast('操作失败：' + (e.message || e), true);
    });
  });
}

/* ===== 模块 15：初始化 ===== */

/** 应用入口 */
function init(){
  if(!window.indexedDB){
    document.getElementById('app').innerHTML =
      '<div class="empty"><div class="empty-mark">' + icon('hanger') +
      '</div><h3>当前浏览器不支持本地数据库</h3><p>请使用 Chrome、Edge 或 Safari 打开本页面。</p></div>';
    return;
  }
  // 应用级点击委托：网格空态的「清空筛选」
  document.getElementById('app').addEventListener('click', function(e){
    var btn = e.target.closest('[data-app-action]');
    if(btn && btn.getAttribute('data-app-action') === 'clear-filters'){
      state.filters.category = '全部';
      state.filters.status = '在橱';
      state.filters.q = '';
      renderWardrobe();
    }
  });
  // 尽早申请持久化存储，独立于数据加载；失败不阻塞应用
  requestPersistence();
  loadState().then(function(){
    router();
    window.addEventListener('hashchange', router);
  }).catch(function(err){
    toast('数据加载失败：' + (err.message || err), true);
  });
}
init();

/* Node 环境导出（仅单元测试使用；浏览器中 module 为 undefined，不执行） */
if(typeof module !== 'undefined' && module.exports){
  module.exports = {
    uid: uid, esc: esc, roundTo: roundTo, toDateStr: toDateStr,
    base64ToBlob: base64ToBlob, filterItems: filterItems, sortItems: sortItems,
    validateDraft: validateDraft, blankItem: blankItem,
    requestPersistence: requestPersistence, getPersistedStatus: getPersistedStatus,
    daysBetween: daysBetween, wearCountRecent: wearCountRecent, lastWornFor: lastWornFor,
    occasionScore: occasionScore, seasonScore: seasonScore, colorHarmony: colorHarmony,
    isEligible: isEligible, normalizeReq: normalizeReq, buildContext: buildContext,
    scoreItem: scoreItem, rankCandidates: rankCandidates,
    generateOutfits: generateOutfits, conflictInfo: conflictInfo,
    defaultAiConfig: defaultAiConfig, migrateAiConfig: migrateAiConfig,
    fetchWithTimeout: fetchWithTimeout, callChat: callChat,
    buildWardrobeSnapshot: buildWardrobeSnapshot, buildRecommendMessages: buildRecommendMessages,
    parseRecommendJson: parseRecommendJson, normalizeAiOutfit: normalizeAiOutfit,
    sameSlots: sameSlots, aiRecommend: aiRecommend,
    TEXT_PROVIDER_PRESETS: TEXT_PROVIDER_PRESETS,
    SLOT_ORDER: SLOT_ORDER, SLOT_CATEGORIES: SLOT_CATEGORIES, SLOT_LABEL: SLOT_LABEL,
    CATEGORIES: CATEGORIES, CATEGORY_SLOT: CATEGORY_SLOT,
    COLOR_PRESETS: COLOR_PRESETS, DATA_VERSION: DATA_VERSION,
    parseLogDate: parseLogDate, logsWithinDays: logsWithinDays,
    countWears: countWears, wearRanking: wearRanking, idleItems: idleItems,
    distribution: distribution, frequencySummary: frequencySummary,
    retireSuggestions: retireSuggestions, problemSuggestions: problemSuggestions
  };
}
