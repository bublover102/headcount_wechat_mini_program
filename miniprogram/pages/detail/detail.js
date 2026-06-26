// pages/detail/detail.js
// 详情页：某统计项目的分组管理 + 查询
const app = getApp();
const db = wx.cloud.database();
const groupsCol = db.collection('groups');

Page({
  data: {
    projectId: '',
    title: '',
    groups: [],
    filteredGroups: [],    // 当前筛选显示的分组
    totalCount: 0,
    loading: true,

    // 筛选
    filterMode: 'all',     // 'all' | 'mine' | 'user'
    filterUserName: '',    // 按名字筛选时的名字
    searchInput: '',       // 搜索框内容

    // 参与者列表（用于查询面板）
    contributors: [],      // [{openid, name}]
    selectedContributor: null,

    showAddModal: false,
    showEditModal: false,
    showSearchPanel: false,
    newGroupName: '',
    newGroupCount: '',
    editGroupId: '',
    editGroupName: '',
    editGroupCount: '',
    submitting: false,
  },

  onLoad(options) {
    const { projectId, title } = options;
    this.setData({ projectId, title: decodeURIComponent(title) });
    wx.setNavigationBarTitle({ title: decodeURIComponent(title) });
    this.startWatch();
  },

  onUnload() {
    if (this._watcher) this._watcher.close();
  },

  // ========== 实时监听 ==========
  startWatch() {
    this.setData({ loading: true });
    const { projectId } = this.data;

    this._watcher = groupsCol
      .where({ projectId })
      .orderBy('createTime', 'asc')
      .watch({
        onChange: snapshot => {
          const groups = snapshot.docs;
          this.processGroups(groups);
        },
        onError: err => {
          console.error('watch error:', err);
          // 权限错误时给出明确提示
          if (err.errCode === -502003 || (err.errMsg && err.errMsg.includes('permission'))) {
            wx.showModal({
              title: '权限不足',
              content: '无法读取分组数据，请检查 groups 集合权限是否设为「所有用户可读写」',
              showCancel: false,
            });
          }
          this.fetchGroups();
        }
      });
  },

  fetchGroups() {
    const { projectId } = this.data;
    groupsCol.where({ projectId }).orderBy('createTime', 'asc').limit(200).get()
      .then(res => this.processGroups(res.data))
      .catch(err => {
        console.error(err);
        this.setData({ loading: false });
      });
  },

  processGroups(groups) {
    // 统计贡献者
    const cMap = new Map();
    const openid = app.globalData.openid || '';
    // 给每条分组打上 _canEdit 标记：仅创建者本人可改/删
    const decorated = groups.map(g => {
      if (!cMap.has(g.creatorOpenid)) {
        cMap.set(g.creatorOpenid, g.creatorName || '未设置昵称');
      }
      return Object.assign({}, g, { _canEdit: g.creatorOpenid === openid });
    });
    const contributors = Array.from(cMap.entries()).map(([oid, name]) => ({ openid: oid, name }));

    this.setData({ groups: decorated, contributors, loading: false });
    this.applyFilter();
  },

  // ========== 筛选逻辑 ==========
  applyFilter() {
    const { groups, filterMode, selectedContributor, searchInput } = this.data;
    const openid = app.globalData.openid;
    let list = groups;

    if (filterMode === 'mine') {
      list = groups.filter(g => g.creatorOpenid === openid);
    } else if (filterMode === 'user' && selectedContributor) {
      list = groups.filter(g => g.creatorOpenid === selectedContributor.openid);
    }

    // 搜索框过滤：同时匹配分组名和创建者
    if (searchInput && searchInput.trim()) {
      const kw = searchInput.trim().toLowerCase();
      list = list.filter(g =>
        g.name.toLowerCase().includes(kw) ||
        (g.creatorName && g.creatorName.toLowerCase().includes(kw))
      );
    }

    const totalCount = list.reduce((s, g) => s + (parseInt(g.count) || 0), 0);
    this.setData({ filteredGroups: list, totalCount });
  },

  onFilterAll() {
    this.setData({ filterMode: 'all', selectedContributor: null, showSearchPanel: false });
    this.applyFilter();
  },

  onFilterMine() {
    this.setData({ filterMode: 'mine', selectedContributor: null, showSearchPanel: false });
    this.applyFilter();
  },

  onSelectContributor(e) {
    const contributor = e.currentTarget.dataset.contributor;
    this.setData({ filterMode: 'user', selectedContributor: contributor, showSearchPanel: false });
    this.applyFilter();
  },

  onSearchInput(e) {
    this.setData({ searchInput: e.detail.value });
    this.applyFilter();
  },

  onClearSearch() {
    this.setData({ searchInput: '' });
    this.applyFilter();
  },

  onToggleSearchPanel() {
    this.setData({ showSearchPanel: !this.data.showSearchPanel });
  },

  onRefresh() {
    if (this._watcher) this._watcher.close();
    this.startWatch();
  },

  // ========== 新增分组 ==========
  onShowAddModal() {
    this.setData({ showAddModal: true, newGroupName: '', newGroupCount: '' });
  },
  onHideAddModal() {
    this.setData({ showAddModal: false });
  },
  onNewGroupNameInput(e) { this.setData({ newGroupName: e.detail.value }); },
  onNewGroupCountInput(e) { this.setData({ newGroupCount: e.detail.value }); },

  onAddGroup() {
    const name = this.data.newGroupName.trim();
    const count = parseInt(this.data.newGroupCount);
    if (!name) { wx.showToast({ title: '请输入分组名称', icon: 'none' }); return; }
    if (isNaN(count) || count < 0) { wx.showToast({ title: '请输入有效人数', icon: 'none' }); return; }

    this.setData({ submitting: true });
    // 走云函数：服务端校验项目成员身份，绕过客户端权限限制
    wx.cloud.callFunction({
      name: 'addGroup',
      data: {
        projectId: this.data.projectId,
        name,
        count,
        creatorName: app.globalData.nickName || '',
      },
    }).then(res => {
      const r = res.result || {};
      if (r.success) {
        this.setData({ showAddModal: false, submitting: false });
        wx.showToast({ title: '添加成功', icon: 'success' });
      } else {
        this.setData({ submitting: false });
        wx.showToast({ title: r.message || '添加失败', icon: 'none' });
      }
    }).catch(err => {
      console.error(err);
      this.setData({ submitting: false });
      wx.showToast({ title: '添加失败', icon: 'none' });
    });
  },

  // ========== 编辑分组 ==========
  onShowEditModal(e) {
    const { id, name, count, canedit } = e.currentTarget.dataset;
    // 二次校验：非创建者不能编辑
    if (!canedit) {
      wx.showToast({ title: '只能编辑自己创建的分组', icon: 'none' });
      return;
    }
    this.setData({ showEditModal: true, editGroupId: id, editGroupName: name, editGroupCount: String(count) });
  },
  onHideEditModal() { this.setData({ showEditModal: false }); },
  onEditGroupNameInput(e) { this.setData({ editGroupName: e.detail.value }); },
  onEditGroupCountInput(e) { this.setData({ editGroupCount: e.detail.value }); },

  onUpdateGroup() {
    const name = this.data.editGroupName.trim();
    const count = parseInt(this.data.editGroupCount);
    if (!name) { wx.showToast({ title: '请输入分组名称', icon: 'none' }); return; }
    if (isNaN(count) || count < 0) { wx.showToast({ title: '请输入有效人数', icon: 'none' }); return; }

    // 提交前再次校验：只能改自己创建的分组
    const target = this.data.groups.find(g => g._id === this.data.editGroupId);
    if (!target || !target._canEdit) {
      wx.showToast({ title: '无权限修改此分组', icon: 'none' });
      this.setData({ showEditModal: false, submitting: false });
      return;
    }

    this.setData({ submitting: true });
    // 走云函数：服务端校验创建者身份
    wx.cloud.callFunction({
      name: 'updateGroup',
      data: {
        groupId: this.data.editGroupId,
        name,
        count,
      },
    }).then(res => {
      const r = res.result || {};
      if (r.success) {
        this.setData({ showEditModal: false, submitting: false });
        wx.showToast({ title: '修改成功', icon: 'success' });
      } else {
        this.setData({ submitting: false });
        wx.showToast({ title: r.message || '修改失败', icon: 'none' });
      }
    }).catch(err => {
      console.error(err);
      this.setData({ submitting: false });
      wx.showToast({ title: '修改失败', icon: 'none' });
    });
  },

  // ========== 删除分组 ==========
  onDeleteGroup(e) {
    const { id, name, canedit } = e.currentTarget.dataset;
    // 二次校验：非创建者不能删除
    if (!canedit) {
      wx.showToast({ title: '只能删除自己创建的分组', icon: 'none' });
      return;
    }
    wx.showModal({
      title: '确认删除',
      content: '确定删除「' + name + '」分组？',
      confirmColor: '#EF4444',
      success: res => {
        if (!res.confirm) return;
        // 弹窗到请求之间再校验一次，防止 UI 状态过期
        const target = this.data.groups.find(g => g._id === id);
        if (!target || !target._canEdit) {
          wx.showToast({ title: '无权限删除此分组', icon: 'none' });
          return;
        }
        // 走云函数：服务端校验创建者身份
        wx.cloud.callFunction({
          name: 'deleteGroup',
          data: { groupId: id },
        }).then(res => {
          const r = res.result || {};
          if (r.success) {
            wx.showToast({ title: '已删除', icon: 'success' });
          } else {
            wx.showToast({ title: r.message || '删除失败', icon: 'none' });
          }
        }).catch(() => wx.showToast({ title: '删除失败', icon: 'none' }));
      }
    });
  },

  onMaskTap() {
    this.setData({ showAddModal: false, showEditModal: false });
  },
  onModalTap() {},
});
