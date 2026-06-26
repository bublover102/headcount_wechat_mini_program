// cloudfunctions/updateGroup/index.js
// 云函数：编辑分组
// 权限：仅分组的 creatorOpenid === openid 可改
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { groupId, name, count } = event;

  // 1. 参数校验
  if (!groupId) return { success: false, code: 'INVALID_PARAM', message: '缺少 groupId' };
  const trimmedName = (name || '').trim();
  if (!trimmedName) return { success: false, code: 'INVALID_PARAM', message: '请输入分组名称' };
  if (trimmedName.length > 20) return { success: false, code: 'INVALID_PARAM', message: '分组名称不超过 20 字' };

  const num = Number(count);
  if (!Number.isFinite(num) || num < 0 || !Number.isInteger(num) || num > 100000) {
    return { success: false, code: 'INVALID_PARAM', message: '请输入有效人数（0-100000）' };
  }

  try {
    // 2. 读取分组
    const groupRes = await db.collection('groups').doc(groupId).get().catch(() => null);
    if (!groupRes || !groupRes.data) {
      return { success: false, code: 'NOT_FOUND', message: '分组不存在' };
    }
    const group = groupRes.data;

    // 3. 权限校验：仅创建者本人可改
    if (group.creatorOpenid !== openid) {
      return { success: false, code: 'FORBIDDEN', message: '只能修改自己创建的分组' };
    }

    // 4. 更新
    await db.collection('groups').doc(groupId).update({
      data: {
        name: trimmedName,
        count: num,
        updateTime: db.serverDate(),
      },
    });
    return { success: true, message: '修改成功' };
  } catch (err) {
    console.error('[updateGroup] error:', err);
    return { success: false, code: 'INTERNAL', message: '操作失败：' + (err.message || JSON.stringify(err)) };
  }
};
