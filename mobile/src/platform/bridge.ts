import Taro from "@tarojs/taro";

export const storage = {
  get<T = string>(key: string): T | null {
    try {
      const val = Taro.getStorageSync(key);
      if (val === "" || val === undefined || val === null) return null;
      return val as T;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown): void {
    try {
      Taro.setStorageSync(key, value);
    } catch {
      // ignore storage quota errors
    }
  },
  remove(key: string): void {
    try {
      Taro.removeStorageSync(key);
    } catch {
      // ignore
    }
  }
};

export const nav = {
  to(url: string): void {
    void Taro.navigateTo({ url });
  },
  switchTab(url: string): void {
    void Taro.switchTab({ url });
  },
  reLaunch(url: string): void {
    void Taro.reLaunch({ url });
  },
  back(): void {
    try {
      const pages = Taro.getCurrentPages();
      if (!pages || pages.length <= 1) {
        void Taro.switchTab({ url: "/pages/index/index" });
        return;
      }
      void Taro.navigateBack().catch(() => {
        void Taro.switchTab({ url: "/pages/index/index" });
      });
    } catch {
      void Taro.switchTab({ url: "/pages/index/index" });
    }
  }
};

export const ui = {
  toast(title: string, icon: "none" | "success" | "error" = "none"): void {
    void Taro.showToast({ title, icon, duration: 2000 });
  },
  async confirm(title: string, content: string): Promise<boolean> {
    const res = await Taro.showModal({ title, content, confirmColor: "#1677ff" });
    return Boolean(res.confirm);
  },
  copy(data: string): void {
    void Taro.setClipboardData({ data });
  },
  callPhone(phoneNumber: string): void {
    if (!phoneNumber) return;
    void Taro.makePhoneCall({ phoneNumber });
  }
};
