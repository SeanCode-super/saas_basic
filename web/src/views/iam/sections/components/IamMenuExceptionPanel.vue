<script setup lang="ts">
import WorkspacePanel from "@/components/platform/WorkspacePanel.vue";
import type { IamMenuRow } from "@/api/modules/iam";

export interface MenuExceptionFormState {
  subjectType: string;
  menuId: number;
  actionCodes: string[];
  status: string;
  remark: string;
}

const props = defineProps<{
  visible: boolean;
  mode: "create" | "edit";
  form: MenuExceptionFormState;
  menus: IamMenuRow[];
  actionsByMenu: Map<number, IamMenuRow[]>;
}>();

const emit = defineEmits<{
  (e: "update:visible", val: boolean): void;
  (e: "save"): void;
}>();
</script>

<template>
  <WorkspacePanel
    :model-value="props.visible"
    :title="props.mode === 'create' ? '新增例外授权' : '编辑例外授权'"
    width="620px"
    @update:model-value="emit('update:visible', $event)"
  >
    <el-form label-position="top">
      <el-form-item label="对象类型">
        <el-select v-model="props.form.subjectType">
          <el-option label="指定用户" value="USER" />
          <el-option label="指定部门" value="DEPARTMENT" />
          <el-option label="指定岗位" value="POSITION" />
          <el-option label="指定公司" value="COMPANY" />
          <el-option label="全企业" value="TENANT" />
        </el-select>
      </el-form-item>
      <el-form-item label="可访问页面">
        <el-select v-model="props.form.menuId" filterable style="width: 100%">
          <el-option
            v-for="item in props.menus.filter((m) => ['MENU', 'LINK'].includes(m.menuType))"
            :key="item.id"
            :label="item.menuName"
            :value="item.id"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="细粒度操作">
        <el-checkbox-group v-model="props.form.actionCodes">
          <el-checkbox
            v-for="btn in props.actionsByMenu.get(props.form.menuId) || []"
            :key="btn.id"
            :value="btn.menuCode"
          >
            {{ btn.menuName }}
          </el-checkbox>
        </el-checkbox-group>
      </el-form-item>
      <el-form-item label="状态">
        <el-radio-group v-model="props.form.status">
          <el-radio-button label="启用" value="ENABLED" />
          <el-radio-button label="停用" value="DISABLED" />
        </el-radio-group>
      </el-form-item>
      <el-form-item label="备注说明">
        <el-input v-model="props.form.remark" type="textarea" :rows="2" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="emit('update:visible', false)">取消</el-button>
      <el-button type="primary" @click="emit('save')">保存例外授权</el-button>
    </template>
  </WorkspacePanel>
</template>
