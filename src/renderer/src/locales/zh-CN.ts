export const labels: Record<string, string> = {
    project: '项目', log: '开发日志', milestone: '里程碑', document: '文档', todo: '待办',
    active: '进行中', paused: '已暂停', completed: '已完成', archived: '已归档',
    planned: '未开始', in_progress: '进行中', cancelled: '已取消',
    progress: '开发进展', issue: '问题记录', decision: '技术决策', review: '阶段复盘'
};
export const logTemplates = [
    { type: 'progress', title: '今日开发进展', body: '## 已完成\n\n## 进行中\n\n## 下一步\n' },
    { type: 'issue', title: '问题排查记录', body: '## 问题现象\n\n## 排查过程\n\n## 根因\n\n## 解决方案\n' },
    { type: 'decision', title: '技术决策记录', body: '## 背景\n\n## 候选方案\n\n## 最终决策与原因\n\n## 影响\n' },
    { type: 'review', title: '阶段复盘', body: '## 阶段目标\n\n## 完成情况\n\n## 问题与经验\n\n## 后续行动\n' }
] as const;
export const copy = {
    brand: '开发轨迹', subtitle: '让每一次开发，都有迹可循。',
    projects: '所有项目', logs: '最近记录', documents: '全部文档', search: '搜索资料', trash: '回收站', tags: '标签管理', settings: '设置',
    save: '保存', cancel: '取消', edit: '编辑', remove: '移入回收站', create: '新建',
    empty: '这里还没有内容', error: '操作失败', success: '已保存', local: '本地存储 · 离线可用',
    privacyTitle: '隐私与使用边界',
    privacySummary: '仅本机存储 · 未加密，请勿保存密码或密钥', manageBackup: '管理备份',
    tagsList: '共享标签', tagsHelp: '标签在项目、日志、里程碑和文档之间共用。重命名会更新所有引用。',
    settingsHelp: '管理本地数据、备份与恢复。',
    tagsEmpty: '还没有标签。可在这里添加，也可在编辑资料时创建。',
    addTag: '添加标签', renameTag: '重命名标签', tagName: '标签名称',
    deleteTag: '删除标签？', tagDeleteHelp: '只移除标签关联，不删除内容。', confirmDelete: '确认删除',
    companies: '项目分组', allCompanies: '全部分组', ungrouped: '未分组', projectCompany: '所属分组',
    addCompany: '新建分组', manageCompanies: '项目分组', companyName: '分组名称',
    renameCompany: '重命名分组', deleteCompany: '删除分组',
    companyHelp: '一个分组可以包含多个项目。项目里的日志、里程碑和文档自动随项目归组。',
    companyDeleteHelp: '删除分组后，所属项目将移到「未分组」，项目、目录和资料都不会被删除。',
    companyEmpty: '还没有项目分组。新建分组后，可以在新建或编辑项目时选择所属分组。',
    documentCategories: '文档分类', manageCategories: '管理文档分类', addCategory: '新建分类', categoryName: '分类名称',
    categoryHelp: '分类适用于所有项目分组。数量包含回收站内的文档及已删除项目中的文档。',
    categoryEmpty: '还没有文档分类。新建分类后即可用于文档。',
    rename: '重命名', delete: '删除', emptyCategoryDelete: '此分类没有文档，可直接删除。',
    migrationTarget: '迁移目标分类', migrationRequired: '请选择文档迁移到哪个分类，文档不会被删除。',
    migrationUnavailable: '请先新建一个分类，再迁移这些文档。',
    renameCategory: '重命名分类', deleteCategory: '删除分类', migrateCategory: '迁移并删除',
    batchGroup: '批量归组', exitBatchGroup: '退出批量归组', moveToGroup: '移动到分组',
    selectPage: '全选本页', targetCompany: '目标分组', clearSelection: '清空选择',
    batchHelp: '只修改项目所属分组，项目里的资料会随项目归组，磁盘文件不会移动。',
    todoTitle: '待办标题', todoDueDate: '截止日期', todoDone: '已完成', todoEmpty: '还没有待办，添加第一条吧。'
};
