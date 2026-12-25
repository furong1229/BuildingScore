// Reuse the recommendation computed by tools/build_library.mjs only for the
// same image. A similar view has its own layout. Never substitute sample masks.
export function matchUploadedPhoto(parts, graph, reference, photoKey, catalog) {
  if (!parts.length) return null;
  const exact = catalog.find(item=>item.sha256 && photoKey==='photo.'+item.sha256)
    || (reference?.exact===true && catalog.find(item=>item.id===reference.id));
  if (exact?.styleBasis && exact.styleReason) {
    return {key:exact.style, reason:exact.styleReason, basis:exact.styleBasis};
  }
  return matchInstrumentation(parts, graph, reference);
}

// The matcher ignores file names, previous choices and historical preset names.
const styleFamilies = [
  [/古典三拱|古典主义|德国古典|哥特|巴洛克|罗曼式|古罗马|拜占庭|双塔式教堂/, 'europe'],
  [/坛庙|明清宫殿|清代宫殿|纪念性宫殿|江南古典园林|江南园林|祠堂|徽派|楼阁|歇山|廊桥|木塔|重檐/, 'china'],
  [/莫卧儿/, 'india'],
  [/奥斯曼|砖砌宣礼塔/, 'arab'],
  [/装饰艺术风格/, 'jazz'],
  [/壳形|解构主义|双曲面|有机建筑/, 'ambient'],
  [/包豪斯|层叠式/, 'minimal'],
  [/玻璃高层|电视塔|摩天轮/, 'citypop'],
  [/科考站|悬索桥|铁桁架|现代主义混凝土/, 'modern']
];

// These are artistic analogies to an atlas entry, never a geolocation claim.
function matchReference(ref) {
  if (typeof ref?.architecture!=='string' || !ref.architecture) return null;
  const key = styleFamilies.find(([pattern]) => pattern.test(ref.architecture))?.[1];
  if (!key) return null;
  // A similar view alone does not establish which campus the photo came from.
  const campus = ref.exact && ref.id==='tsinghua';
  const reason = campus ? '参考古典立面与校园交响乐传统'
    : ref.exact ? '参考'+ref.architecture : '与曲库中的'+ref.architecture+'相似';
  return {key, reason, basis:'atlas'};
}

export function matchInstrumentation(parts, graph, reference) {
  if (!parts.length) return null;
  const known = matchReference(reference);
  if (known) return known;
  const quantities = new Map();
  for (const c of parts) {
    const name = (c.semanticLabel || c.label || '').toLowerCase();
    quantities.set(name,(quantities.get(name) || 0) + 1);
  }
  const n = (...labels) => labels.reduce((sum,k)=>sum+(quantities.get(k)||0),0);
  const roofs = n('roof','roof eave'), columns = n('column');
  const glass = n('glass facade','metal wall'), windows = n('window');
  const repeated = graph.groups.some(g=>g.repeated);
  const pairs = graph.links.filter(link=>link.type==='mirror').length;
  const suggest = (key, reason) => ({key, reason, basis:'geometry'});
  // A combination of visible details can guide a musical treatment without
  // assigning an architectural identity to a previously unseen photograph.
  if (roofs>=2 && n('stone balustrade','finial','bracket set') && columns)
    return suggest('china','层叠屋面与柱列适合民乐呼应');
  if (n('arch')>=2 && columns>=2)
    return suggest('europe','成组拱券与柱列适合声部应答');
  if (n('curved facade')>=2 && n('curved facade')>=glass)
    return suggest('ambient','用延展的长音描绘连续曲面');
  if (roofs>=2 && (repeated || glass))
    return suggest('guofeng',glass?'屋面与现代立面的对比':'用电子节拍呼应重复的屋面构图');
  if (repeated) return suggest('minimal','用重复动机呼应规整构件');
  if (n('balcony')>=2 && windows>=3)
    return suggest('citypop','用反拍回应阳台与窗列的交错');
  if (glass>=2 || n('concrete slab')>=2)
    return suggest('modern','用清晰节拍勾勒立面分块');
  if (windows>=3) return suggest('lofi','用循环和弦呼应窗列');
  if (pairs>=2 && columns>=2) return suggest('europe','用对位声部呼应对称柱列');
  if (roofs>=2) return suggest('ambient','用持续音衔接屋面轮廓');
  if (pairs) return suggest('minimal','用动机变化回应镜像构件');
  return {key:'modern',reason:'可辨特征较少，先用现代配器试听',basis:'fallback'};
}
