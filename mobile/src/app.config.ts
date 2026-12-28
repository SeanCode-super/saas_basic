export default defineAppConfig({
  pages: [
    "pages/index/index",
    "pages/workflow/list",
    "pages/crm/customers",
    "pages/contact/index",
    "pages/profile/profile",
    "pages/profile/workspaces",
    "pages/profile/edit",
    "pages/profile/password",
    "pages/profile/sessions",
    "pages/workflow/apply",
    "pages/crm/follow-up",
    "pages/erp/inventory",
    "pages/notify/index",
    "pages/ai/index",
    "pages/dynamic/records",
    "pages/industry/app",
    "pages/real-estate/workbench",
    "pages/real-estate/opportunities",
    "pages/real-estate/projects",
    "pages/real-estate/trade",
    "pages/real-estate/finance",
    "pages/real-estate/dispatch",
    "pages/real-estate/team",
    "pages/real-estate/queue",
    "pages/real-estate/directory",
    "pages/login/login"
  ],
  window: {
    navigationStyle: "custom",
    backgroundTextStyle: "dark",
    navigationBarBackgroundColor: "#ffffff",
    navigationBarTitleText: "天枢协同云平台",
    navigationBarTextStyle: "black",
    backgroundColor: "#f8fafc"
  },
  tabBar: {
    color: "#64748b",
    selectedColor: "#1677ff",
    borderStyle: "white",
    backgroundColor: "#ffffff",
    list: [
      {
        pagePath: "pages/index/index",
        text: "工作台",
        iconPath: "static/tabs/workbench.png",
        selectedIconPath: "static/tabs/workbench-active.png"
      },
      {
        pagePath: "pages/workflow/list",
        text: "待办审批",
        iconPath: "static/tabs/workflow.png",
        selectedIconPath: "static/tabs/workflow-active.png"
      },
      {
        pagePath: "pages/crm/customers",
        text: "客户外勤",
        iconPath: "static/tabs/crm.png",
        selectedIconPath: "static/tabs/crm-active.png"
      },
      {
        pagePath: "pages/contact/index",
        text: "通讯录",
        iconPath: "static/tabs/contact.png",
        selectedIconPath: "static/tabs/contact-active.png"
      },
      {
        pagePath: "pages/profile/profile",
        text: "我的",
        iconPath: "static/tabs/profile.png",
        selectedIconPath: "static/tabs/profile-active.png"
      }
    ]
  }
});
