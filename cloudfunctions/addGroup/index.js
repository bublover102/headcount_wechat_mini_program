// cloudfunctions/addGroup/index.js
// 云函数：新增分组
// 权限：必须是项目成员（projects.memberOpenids 包含 openid）
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { projectId, name, count, creatorName } = event;

  // 1. 参数校验
  if (!projectId) return { success: false, code: 'INVALID_PARAM', message: '缺少 projectId' };
  const trimmedName = (name || '').trim();
  if (!trimmedName) return { success: false, code: 'INVALID_PARAM', message: '请输入分组名称' };
  if (trimmedName.length > 20) return { success: false, code: 'INVALID_PARAM', message: '分组名称不超过 20 字' };

  const num = Number(count);
  if (!Number.isFinite(num) || num < 0 || !Number.isInteger(num) || num > 100000) {
    return { success: false, code: 'INVALID_PARAM', message: '请输入有效人数（0-100000）' };
  }

  try {
    // 2. 校验项目存在且当前用户是成员
    const projectRes = await db.collection('projects').doc(projectId).get().catch(() => null);
    if (!projectRes || !projectRes.data) {
      return { success: false, code: 'NOT_FOUND', message: '项目不存在' };
    }
    const project = projectRes.data;
    const members = project.memberOpenids || [];
    if (!members.includes(openid)) {
      return { success: false, code: 'FORBIDDEN', message: '你不是该项目的成员，无法添加分组' };
    }

    // 3. 写入分组
    const res = await db.collection('groups').add({
      data: {
        projectId,
        name: trimmedName,
        count: num,
        creatorOpenid: openid,
        creatorName: (creatorName || '').trim() || '未设置昵称',
        createTime: db.serverDate(),
      },
    });
    return { success: true, _id: res._id, message: '添加成功' };
  } catch (err) {
    console.error('[addGroup] error:', err);
    return { success: false, code: 'INTERNAL', message: '操作失败：' + (err.message || JSON.stringify(err)) };
  }
};
