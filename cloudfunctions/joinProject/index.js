// cloudfunctions/joinProject/index.js
// 云函数：加入统计项目（绕过客户端数据库权限限制）
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { shareCode } = event;

  console.log('[joinProject] openid:', openid, ', shareCode:', shareCode);

  if (!shareCode) {
    return { success: false, message: '缺少分享码' };
  }

  try {
    // 1. 查找对应的项目
    const projectRes = await db.collection('projects')
      .where({ shareCode: shareCode.toUpperCase() })
      .limit(1)
      .get();

    if (!projectRes.data || projectRes.data.length === 0) {
      return { success: false, message: '分享码不存在' };
    }

    const project = projectRes.data[0];
    console.log('[joinProject] found project:', project._id, project.title);

    // 2. 检查是否已加入
    if (project.memberOpenids && project.memberOpenids.includes(openid)) {
      return {
        success: false,
        message: '你已在该项目中',
        alreadyJoined: true,
        project: { _id: project._id, title: project.title }
      };
    }

    // 3. 加入项目：将 openid 添加到 memberOpenids
    // 如果 memberOpenids 不存在，先初始化为 [openid]；否则 push
    const updateData = project.memberOpenids
      ? { memberOpenids: _.push(openid) }
      : { memberOpenids: [openid] };

    await db.collection('projects').doc(project._id).update({
      data: updateData
    });

    console.log('[joinProject] joined successfully, openid pushed to memberOpenids');

    return {
      success: true,
      message: '加入成功',
      project: {
        _id: project._id,
        title: project.title,
      }
    };
  } catch (err) {
    console.error('[joinProject] error:', err);
    return { success: false, message: '操作失败：' + (err.message || JSON.stringify(err)) };
  }
};
