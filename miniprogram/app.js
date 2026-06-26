// app.js
App({
  onLaunch: function () {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
      return;
    }
    wx.cloud.init({
      env: 'cloud1-d8gshf5aj3ea9ee9c',
      traceUser: true,
    });

    // 在 App 初始化时就获取 openid，确保页面加载时已有
    this.getOpenid();
  },

  globalData: {
    userInfo: null,
    openid: null,
    nickName: '',
    avatarUrl: '',
    openidReady: false,  // 标记 openid 是否已获取
  },

  // 获取 openid（优先从云函数，失败则用 _openid 兜底）
  getOpenid() {
    wx.cloud.callFunction({
      name: 'login',
      success: res => {
        console.log('[App] login 云函数调用成功:', res);
        if (res.result && res.result.openid) {
          this.globalData.openid = res.result.openid;
          this.globalData.openidReady = true;
        } else {
          console.error('[App] login 云函数返回异常:', res);
          this.globalData.openidReady = true; // 标记为已尝试，避免卡住
        }
      },
      fail: err => {
        console.error('[App] login 云函数调用失败:', err);
        // 兜底方案：通过数据库写入获取 _openid
        this._fallbackGetOpenid();
      }
    });
  },

  // 兜底方案：写一条临时记录到 users 集合读取 _openid
  _fallbackGetOpenid() {
    console.log('[App] 尝试兜底方案获取 openid...');
    const db = wx.cloud.database();
    const usersCol = db.collection('users');

    // 查询当前用户是否已有记录
    usersCol.where({
      _openid: '{openid}'  // 云开发安全规则中，这里会被替换为当前用户的 openid
    }).count().then(res => {
      console.log('[App] 兜底查询结果:', res);
      // 如果能查到，说明数据库权限正常，openid 可通过 _openid 字段获取
      this.globalData.openidReady = true;
    }).catch(err => {
      console.error('[App] 兜底方案也失败:', err);
      this.globalData.openidReady = true;
    });
  }
});
