// pages/home/home.js
// 首页：统计项目（大分组）列表
const app = getApp();
const db = wx.cloud.database();
const projectsCol = db.collection('projects');

Page({
  data: {
    isLogin: false,
    userInfo: null,
    projects: [],          // 我的项目 + 加入的项目
    loading: true,
    showAddModal: false,
    showJoinModal: false,
    newTitle: '',
    joinCode: '',
    submitting: false,
    tab: 'all',            // 'all' | 'mine'
    pendingShareProject: null, // 等待分享的项目（用于右上角菜单分享）
    openid: '',              // 当前用户 openid（用于 wxml 判断创建者）
    nickName: '',            // 当前用户昵称（显示用）
    showNickModal: false,    // 设置昵称弹窗
    nickInput: '',           // 昵称输入框
  },

  onLoad(options) {
    // 支持从分享链接打开：自动填入分享码并弹出加入弹窗
    if (options && options.shareCode) {
      this._autoJoinCode = options.shareCode;
    }
    this.initUser();
  },

  onShow() {
    // 每次返回首页刷新列表
    if (this.data.isLogin) this.fetchProjects();
  },

  onUnload() {
    if (this._watcher) this._watcher.close();
  },

  // ========== 登录 ==========
  initUser() {
    const g = app.globalData;

    // 如果 app.js 已经获取到 openid，直接使用
    if (g.openid) {
      this.setData({ isLogin: true, openid: g.openid, nickName: g.nickName || '' });
      this.loadNickname();
      return;
    }

    // 如果 app.js 还没获取完，等一下再试
    if (!g.openidReady) {
      wx.showLoading({ title: '初始化中...', mask: true });
      this._waitOpenid();
      return;
    }

    // openidReady 但 openid 仍为空 → 云函数可能未部署，尝试直接调用
    this._directLogin();
  },

  // 等待 app.js 的 openid 获取完成（最多等 5 秒）
  _waitOpenid() {
    let retry = 0;
    const timer = setInterval(() => {
      retry++;
      const g = app.globalData;
      if (g.openid) {
        clearInterval(timer);
        wx.hideLoading();
        this.setData({ isLogin: true, openid: g.openid, nickName: g.nickName || '' });
        this.loadNickname();
      } else if (retry >= 25) {  // 5秒超时
        clearInterval(timer);
        wx.hideLoading();
        this._directLogin();
      }
    }, 200);
  },

  // 直接调用 login 云函数
  _directLogin() {
    wx.showLoading({ title: '登录中...', mask: true });
    wx.cloud.callFunction({
      name: 'login',
      success: res => {
        console.log('[Home] login 成功:', res);
        wx.hideLoading();
        if (res.result && res.result.openid) {
          app.globalData.openid = res.result.openid;
          this.setData({ isLogin: true, openid: res.result.openid });
          this.loadNickname();
        } else {
          console.error('[Home] login 返回异常:', res);
          this.setData({ loading: false });
          wx.showModal({
            title: '登录异常',
            content: '云函数返回数据异常，请检查 login 云函数是否正确部署。返回内容：' + JSON.stringify(res),
            showCancel: false,
          });
        }
      },
      fail: err => {
        wx.hideLoading();
        console.error('[Home] login 失败:', err);
        this.setData({ loading: false });
        wx.showModal({
          title: '登录失败',
          content: '云函数调用失败，请检查：\n1. login 云函数是否已部署\n2. 云开发是否已开通\n3. 云环境 ID 是否正确\n\n错误信息：' + (err.errMsg || JSON.stringify(err)),
          showCancel: false,
        });
      }
    });
  },

  onLogin() { this.initUser(); },

  // ========== 昵称管理 ==========
  loadNickname() {
    const usersCol = db.collection('users');
    const openid = app.globalData.openid;

    usersCol.where({ _openid: openid }).get().then(res => {
      if (res.data && res.data.length > 0) {
        const nick = res.data[0].nickName || '';
        app.globalData.nickName = nick;
        this.setData({ nickName: nick });
        if (!nick) {
          this.setData({ showNickModal: true, nickInput: '' });
        }
      } else {
        this.setData({ showNickModal: true, nickInput: '' });
      }
      this.fetchProjects();
    }).catch(err => {
      console.error('loadNickname error:', err);
      // 集合不存在时，弹出设置昵称弹窗
      if (err.errCode === -502005 || (err.errMsg && err.errMsg.includes('not exist'))) {
        console.warn('[loadNickname] users 集合不存在，引导用户设置昵称');
        this.setData({ showNickModal: true, nickInput: '' });
        this.setData({ loading: false });
      }
      this.fetchProjects();
    });
  },

  onNickInput(e) {
    this.setData({ nickInput: e.detail.value });
  },

  onSaveNickname() {
    const nick = this.data.nickInput.trim();
    if (!nick) {
      wx.showToast({ title: '请输入昵称', icon: 'none' });
      return;
    }
    wx.showLoading({ title: '保存中...', mask: true });
    const usersCol = db.collection('users');
    const openid = app.globalData.openid;

    usersCol.where({ _openid: openid }).get().then(res => {
      if (res.data && res.data.length > 0) {
        return usersCol.doc(res.data[0]._id).update({ data: { nickName: nick } });
      } else {
        return usersCol.add({ data: { nickName: nick } });
      }
    }).then(() => {
      app.globalData.nickName = nick;
      this.setData({ showNickModal: false, nickName: nick });
      wx.hideLoading();
      wx.showToast({ title: '昵称已保存', icon: 'success' });
    }).catch(err => {
      wx.hideLoading();
      console.error('saveNickname error:', err);
      wx.showToast({ title: '保存失败', icon: 'none' });
    });
  },

  onShowNickModal() {
    this.setData({ showNickModal: true, nickInput: this.data.nickName });
  },

  onHideNickModal() {
    this.setData({ showNickModal: false });
  },

  // ========== 获取项目列表 ==========
  // 优先通过云函数（绕过客户端权限限制），失败则降级到客户端查询
  fetchProjects() {
    this.setData({ loading: true });
    const openid = app.globalData.openid;
    if (!openid) {
      this.setData({ loading: false, projects: [] });
      return;
    }

    wx.cloud.callFunction({
      name: 'getMyProjects',
      success: res => {
        console.log('[fetchProjects] 云函数返回:', res);
        if (res.result && res.result.success && res.result.projects) {
          this.setData({ projects: res.result.projects, loading: false });
        } else {
          console.warn('[fetchProjects] 云函数返回异常，尝试客户端降级查询:', res);
          this._fetchProjectsFallback();
        }

        // 如果从分享链接打开，自动填入分享码并弹出加入弹窗
        if (this._autoJoinCode) {
          const code = this._autoJoinCode;
          this._autoJoinCode = null;
          this.setData({ showJoinModal: true, joinCode: code });
        }
      },
      fail: err => {
        console.warn('[fetchProjects] 云函数调用失败，降级到客户端查询:', err);
        this._fetchProjectsFallback();

        if (this._autoJoinCode) {
          const code = this._autoJoinCode;
          this._autoJoinCode = null;
          this.setData({ showJoinModal: true, joinCode: code });
        }
      }
    });
  },

  // 降级方案：客户端直接查询（需要 projects 集合权限设为"所有用户可读"）
  _fetchProjectsFallback() {
    const openid = app.globalData.openid;
    const MAX = 100;
    Promise.all([
      projectsCol.where({ creatorOpenid: openid }).orderBy('createTime', 'desc').limit(MAX).get(),
      projectsCol.where({ memberOpenids: db.command.elemMatch(db.command.eq(openid)) }).orderBy('createTime', 'desc').limit(MAX).get(),
    ]).then(([myRes, joinedRes]) => {
      const map = new Map();
      [...myRes.data, ...joinedRes.data].forEach(p => map.set(p._id, p));
      const projects = Array.from(map.values()).sort((a, b) => {
        const ta = a.createTime ? new Date(a.createTime).getTime() : 0;
        const tb = b.createTime ? new Date(b.createTime).getTime() : 0;
        return tb - ta;
      });
      console.log('[fetchProjectsFallback] 查询成功，共', projects.length, '个项目');
      this.setData({ projects, loading: false });
    }).catch(err => {
      console.error('[fetchProjectsFallback] 降级查询也失败:', err);
      this.setData({ loading: false, projects: [] });
    });
  },

  onRefresh() { this.fetchProjects(); },

  // ========== 切换 Tab ==========
  onTabChange(e) {
    this.setData({ tab: e.currentTarget.dataset.tab });
  },

  // ========== 新建统计项目 ==========
  onShowAddModal() {
    this.setData({ showAddModal: true, newTitle: '' });
  },
  onHideAddModal() {
    this.setData({ showAddModal: false });
  },
  onNewTitleInput(e) {
    this.setData({ newTitle: e.detail.value });
  },
  onCreateProject() {
    const title = this.data.newTitle.trim();
    if (!title) {
      wx.showToast({ title: '请输入统计标题', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    const openid = app.globalData.openid;
    const shareCode = Math.random().toString(36).slice(2, 8).toUpperCase();

    projectsCol.add({
      data: {
        title,
        shareCode,
        creatorOpenid: openid,
        creatorName: app.globalData.nickName || '未设置昵称',
        memberOpenids: [openid],
        createTime: db.serverDate(),
      }
    }).then(() => {
      this.setData({ showAddModal: false, submitting: false });
      wx.showToast({ title: '创建成功', icon: 'success' });
      this.fetchProjects();
    }).catch(err => {
      console.error(err);
      this.setData({ submitting: false });
      wx.showToast({ title: '创建失败', icon: 'none' });
    });
  },

  // ========== 加入项目 ==========
  // 优先通过云函数，失败则降级到客户端操作
  onShowJoinModal() {
    this.setData({ showJoinModal: true, joinCode: '' });
  },
  onHideJoinModal() {
    this.setData({ showJoinModal: false });
  },
  onJoinCodeInput(e) {
    this.setData({ joinCode: e.detail.value });
  },
  onJoinProject() {
    const code = this.data.joinCode.trim().toUpperCase();
    if (!code) {
      wx.showToast({ title: '请输入分享码', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });

    wx.cloud.callFunction({
      name: 'joinProject',
      data: { shareCode: code },
      success: res => {
        console.log('[onJoinProject] 云函数返回:', res);
        this.setData({ submitting: false });

        if (res.result && res.result.success) {
          this.setData({ showJoinModal: false });
          wx.showToast({ title: '加入成功', icon: 'success' });
          this.fetchProjects();
          setTimeout(() => {
            const project = res.result.project;
            wx.navigateTo({
              url: '/pages/detail/detail?projectId=' + project._id + '&title=' + encodeURIComponent(project.title)
            });
          }, 800);
        } else if (res.result && res.result.alreadyJoined) {
          const project = res.result.project;
          wx.showToast({ title: '你已在该项目中', icon: 'none' });
          this.setData({ showJoinModal: false });
          setTimeout(() => {
            wx.navigateTo({
              url: '/pages/detail/detail?projectId=' + project._id + '&title=' + encodeURIComponent(project.title)
            });
          }, 500);
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '加入失败', icon: 'none' });
        }
      },
      fail: err => {
        console.warn('[onJoinProject] 云函数调用失败，降级到客户端操作:', err);
        this._joinProjectFallback(code);
      }
    });
  },

  // 降级方案：客户端直接查询并更新（需要 projects 集合权限允许读写）
  _joinProjectFallback(code) {
    const openid = app.globalData.openid;
    projectsCol.where({ shareCode: code }).get().then(res => {
      if (!res.data || res.data.length === 0) {
        this.setData({ submitting: false });
        wx.showToast({ title: '分享码不存在', icon: 'none' });
        return;
      }
      const project = res.data[0];
      if (project.memberOpenids && project.memberOpenids.includes(openid)) {
        this.setData({ submitting: false, showJoinModal: false });
        wx.showToast({ title: '你已在该项目中', icon: 'none' });
        setTimeout(() => {
          wx.navigateTo({
            url: '/pages/detail/detail?projectId=' + project._id + '&title=' + encodeURIComponent(project.title)
          });
        }, 500);
        return;
      }
      return projectsCol.doc(project._id).update({
        data: { memberOpenids: db.command.push(openid) }
      }).then(() => {
        this.setData({ showJoinModal: false, submitting: false });
        wx.showToast({ title: '加入成功', icon: 'success' });
        this.fetchProjects();
        setTimeout(() => {
          wx.navigateTo({
            url: '/pages/detail/detail?projectId=' + project._id + '&title=' + encodeURIComponent(project.title)
          });
        }, 800);
      });
    }).catch(err => {
      console.error('[_joinProjectFallback] 降级加入也失败:', err);
      this.setData({ submitting: false });
      wx.showModal({
        title: '加入失败',
        content: '请检查：\n1. joinProject 和 getMyProjects 云函数是否已部署\n2. projects 集合权限是否设为「所有用户可读写」\n\n错误：' + (err.errMsg || JSON.stringify(err)),
        showCancel: false,
      });
    });
  },

  // ========== 进入项目详情 ==========
  onEnterProject(e) {
    const { id, title } = e.currentTarget.dataset;
    wx.navigateTo({
      url: '/pages/detail/detail?projectId=' + id + '&title=' + encodeURIComponent(title)
    });
  },

  // ========== 删除项目（仅创建者）==========
  onDeleteProject(e) {
    const { id, title } = e.currentTarget.dataset;
    wx.showModal({
      title: '确认删除',
      content: '删除「' + title + '」项目后，其下所有分组也会删除，不可恢复。',
      confirmColor: '#EF4444',
      success: res => {
        if (!res.confirm) return;
        wx.showLoading({ title: '删除中...' });
        db.collection('groups').where({ projectId: id }).get().then(r => {
          const removes = r.data.map(g => db.collection('groups').doc(g._id).remove());
          return Promise.all(removes);
        }).then(() => {
          return projectsCol.doc(id).remove();
        }).then(() => {
          wx.hideLoading();
          wx.showToast({ title: '已删除', icon: 'success' });
          this.fetchProjects();
        }).catch(err => {
          wx.hideLoading();
          console.error(err);
          wx.showToast({ title: '删除失败', icon: 'none' });
        });
      }
    });
  },

  // ========== 分享功能 ==========
  onShowShareMenu(e) {
    const { id, title, code } = e.currentTarget.dataset;
    const project = this.data.projects.find(p => p._id === id);
    if (!project) return;

    wx.showActionSheet({
      itemList: ['复制分享码', '微信分享'],
      success: (res) => {
        if (res.tapIndex === 0) {
          wx.setClipboardData({
            data: code,
            success: () => wx.showToast({ title: '分享码已复制', icon: 'success' }),
          });
        } else if (res.tapIndex === 1) {
          this.setData({ pendingShareProject: project });
          wx.showToast({ title: '请点击右上角 ··· 分享', icon: 'none', duration: 2500 });
        }
      }
    });
  },

  onShareAppMessage() {
    const p = this.data.pendingShareProject;
    if (!p) return { title: '人数统计', path: '/pages/home/home' };
    return {
      title: '来一起统计「' + p.title + '」的人数吧',
      path: '/pages/home/home?shareCode=' + p.shareCode,
    };
  },

  onMaskTap() {
    this.setData({ showAddModal: false, showJoinModal: false });
  },
  onModalTap() {},
});
