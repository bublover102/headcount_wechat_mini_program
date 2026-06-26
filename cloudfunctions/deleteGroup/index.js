// cloudfunctions/deleteGroup/index.js
// 云函数：删除分组
// 权限：仅分组的 creatorOpenid === openid 可删
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { groupId } = event;

  if (!groupId) return { success: false, code: 'INVALID_PARAM', message: '缺少 groupId' };

  try {
    // 1. 读取分组
    const groupRes = await db.collection('groups').doc(groupId).get().catch(() => null);
    if (!groupRes || !groupRes.data) {
      return { success: false, code: 'NOT_FOUND', message: '分组不存在' };
    }
    const group = groupRes.data;

    // 2. 权限校验：仅创建者本人可删
    if (group.creatorOpenid !== openid) {
      return { success: false, code: 'FORBIDDEN', message: '只能删除自己创建的分组' };
    }

    // 3. 删除
    await db.collection('groups').doc(groupId).remove();
    return { success: true, message: '已删除' };
  } catch (err) {
    console.error('[deleteGroup] error:', err);
    return { success: false, code: 'INTERNAL', message: '操作失败：' + (err.message || JSON.stringify(err)) };
  }
};
