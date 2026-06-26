// cloudfunctions/getMyProjects/index.js
// 云函数：获取我创建的 + 我加入的所有项目（绕过客户端数据库权限限制）
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  console.log('[getMyProjects] openid:', openid);

  try {
    const MAX = 100;

    // 查询1：我创建的项目
    const createdRes = await db.collection('projects')
      .where({ creatorOpenid: openid })
      .orderBy('createTime', 'desc')
      .limit(MAX)
      .get();

    // 查询2：我加入的项目（memberOpenids 数组包含我的 openid）
    // 使用显式 elemMatch 语法，确保数组查询可靠
    const joinedRes = await db.collection('projects')
      .where({
        memberOpenids: _.elemMatch(_.eq(openid))
      })
      .orderBy('createTime', 'desc')
      .limit(MAX)
      .get();

    console.log('[getMyProjects] created:', createdRes.data.length, ', joined:', joinedRes.data.length);

    // 去重合并
    const map = new Map();
    [...createdRes.data, ...joinedRes.data].forEach(p => map.set(p._id, p));

    // 按创建时间降序排列
    const projects = Array.from(map.values()).sort((a, b) => {
      const ta = a.createTime ? new Date(a.createTime).getTime() : 0;
      const tb = b.createTime ? new Date(b.createTime).getTime() : 0;
      return tb - ta;
    });

    console.log('[getMyProjects] total unique projects:', projects.length);

    return { success: true, projects };
  } catch (err) {
    console.error('[getMyProjects] error:', err);
    return { success: false, message: '查询失败：' + (err.message || JSON.stringify(err)), projects: [] };
  }
};
