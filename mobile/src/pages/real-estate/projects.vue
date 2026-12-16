<template>
  <ReAccessNotice v-if="estateAccess !== 'allowed'" :state="estateAccess" @retry="retryAccess"/>
  <ReCityProjectMap v-else-if="mapEntry" :initial="mapContext" :visible="mapVisible"
    @detail="openFromCityMap" @archive="openCityArchive" @create="startCityProject"/>
  <view v-else class="estate-page re-projects-page">
    <ReMobileNav active="projects" :title="fromCityMap && routeIntent==='create'?'新建项目':fromCityMap && detailView?detailTitle:'项目台账'"
      :back-label="fromCityMap?'返回地图':undefined" :on-return="fromCityMap?()=>backToCityMap():undefined"/>
    <view v-if="snapshotOnly" class="sync-issue">离线房源资料 · {{ snapshotAt }} 保存 · 每盘最多 200 套，联网后核对现价与房态</view>
    <view v-if="syncIssue" class="sync-issue" role="status"><text>{{ syncIssue }}</text><button size="mini" @click="refreshCurrent">重新同步</button></view>
    <view v-if="loadIssue || dataIssue" class="sync-issue" role="status"><text>{{ dataIssue || loadIssue }}</text><button size="mini" @click="loadInitial">重新加载</button></view>
    <view v-if="!fromCityMap || (!detailView && routeIntent!=='create')" class="header-bar">
      <view style="display: flex; justify-content: space-between; align-items: center; gap: 8px">
        <text class="title">{{fromCityMap?'全部项目台账':'在售项目与 AI 选房'}}</text>
        <button v-if="projectListReady && !dataIssue && !snapshotOnly && hasReAction('unit')" size="mini" class="project-primary" type="primary" @click="openNewProjectSheet">新建项目</button>
      </view>
      
    </view>

    <text v-if="!dataIssue && !projectListReady && !snapshotOnly" role="status" class="estate-load-hint">正在读取项目…</text>
    <template v-if="!dataIssue && (projectListReady || snapshotOnly)">
    <view v-if="!showCreateSheet && routeIntent!=='create'" class="proj-sections"><button v-for="s in (detailView?detailModes:mobileModes)" :key="s.key" size="mini" :class="{chosen:s.key===projectLeaf}" @click="openMode(s.key)">{{s.label}}</button></view>
    <view v-if="showCreateSheet" class="re-sheet-card">
      <text class="title" style="font-size: 28rpx; margin-bottom: 10rpx">{{ editing ? '编辑项目资料' : '新建在售项目' }}</text>
      <label class="location-label">项目城市<input v-model="newProj.city" class="buyer-input" placeholder="请输入城市" aria-label="项目城市"/></label>
      <label class="location-label">小区名称<input v-model="communityKeyword" class="buyer-input" confirm-type="search" placeholder="例如：玉带湾" aria-label="小区名称" @confirm="searchCommunities"/></label>
      <view class="location-actions">
        <button size="mini" class="project-primary" type="primary" :disabled="placeSearch.state==='loading'" :loading="placeSearch.state==='loading'" @click="searchCommunities">搜索小区</button>
        <button size="mini" :disabled="mapPreparing" :loading="mapPreparing" @click="chooseMapLocation">地图选点</button>
      </view>
      <text v-if="placeSearch.message" class="location-message" role="status">{{placeSearch.message}}</text>
      <view v-for="c in placeSearch.items" :key="[c.source,c.name,c.longitude,c.latitude].join('/')" class="re-comm-item">
        <button class="community-choice" @click="pickCommunity(c)">
          <text class="unit-name">{{ c.name }}</text>
          <text class="reason">{{ [c.city,c.district,c.address].filter(Boolean).join(' · ') }}</text>
          <text v-if="c.placeType || c.positionPrecision" class="reason">{{[c.placeType,c.positionPrecision].filter(Boolean).join(' · ')}}</text>
        </button>
        <button v-if="osmSource(c.sourceUrl)" class="map-credit" @click="openMapSource(c.sourceUrl)">查看地图来源</button>
      </view>
      <button v-if="hasOsmResults" class="map-credit" @click="openMapSource(osmCredit)">© OpenStreetMap contributors</button>
      <!-- #ifdef H5 || APP-PLUS -->
      <view v-if="pickerStart" class="project-pin-picker">
        <text>点选楼盘在地图上的位置</text>
        <ReLocationMap :center="pickerStart" :zoom="pickerZoom" :city="newProj.city" :selected-point="pendingPoint" picking @pick="pendingPoint=$event"/>
        <view class="location-actions">
          <button class="project-primary" type="primary" size="mini" :disabled="!pendingPoint" @click="confirmMapPoint">使用这个位置</button>
          <button size="mini" @click="cancelMapPoint">取消选点</button>
        </view>
      </view>
      <!-- #endif -->
      <text v-if="locationNotice" class="location-message" role="status">{{locationNotice}}</text>
      <label class="location-label">项目编码<input v-model="newProj.projectCode" :disabled="!!editing" class="buyer-input project-code-input" aria-label="项目编码"/></label>
      <label class="location-label">项目名称<input v-model="newProj.projectName" class="buyer-input" placeholder="选小区后自动带入" aria-label="项目名称"/></label>
      <label class="location-label">区县 / 板块<input v-model="newProj.district" class="buyer-input" placeholder="请输入所在区县或板块" aria-label="区县或板块"/></label>
      <label class="location-label">楼盘地址<input v-model="newProj.address" class="buyer-input" placeholder="楼盘所在街道及门牌号" aria-label="楼盘地址"/></label>
      <label class="location-label">售楼处地址<input v-model="newProj.salesOfficeAddress" class="buyer-input" placeholder="可选填" aria-label="售楼处地址"/></label>
      <text v-if="mapPoint(newProj.longitude,newProj.latitude)" class="map-tip" style="margin-bottom: 8px">
        已选坐标：{{ newProj.longitude }}, {{ newProj.latitude }} ({{ newProj.coordSystem }})
      </text>
      <label v-for="(label,key) in {filingContactName:'报备人',filingContactPhone:'报备人联系方式',registeredName:'备案名称',developerName:'开发商',agencyName:'代理单位',propertyCompany:'物业公司',businessHours:'接待时间',receivingLegalEntity:'收款主体'}" :key="key" class="location-label">{{label}}<input v-model="other[key]" class="buyer-input"/></label>
      <picker :range="['自营项目','代理项目']" @change="newProj.saleMode=Number($event.detail.value)?'AGENCY':'SELF_MANAGED'"><view class="sheet-picker-bar"><text>合作方式：{{newProj.saleMode==='AGENCY'?'代理项目':'自营项目'}}</text><text class="sheet-arrow">›</text></view></picker>
      <picker :range="Object.values(projectStages)" @change="newProj.saleStatus=Object.keys(projectStages)[Number($event.detail.value)]"><view class="sheet-picker-bar"><text>销售状态：{{projectStages[newProj.saleStatus]}}</text><text class="sheet-arrow">›</text></view></picker>
      <view v-for="(c,i) in draftContacts" :key="i" class="contact-draft-card">
        <view class="contact-draft-grid">
          <input v-model="c.name" class="buyer-input" placeholder="联系人姓名"/>
          <input v-model="c.role" class="buyer-input" placeholder="职责"/>
        </view>
        <input v-model="c.phone" class="buyer-input" placeholder="联系方式"/>
        <view class="contact-draft-foot">
          <label class="contact-switch"><switch :checked="c.internalOnly!==false" @change="c.internalOnly=$event.detail.value"/><text>仅内部可见</text></label>
          <button class="contact-del-btn" @click="draftContacts.splice(i,1)">移除</button>
        </view>
      </view>
      <button class="sheet-add-btn" @click="draftContacts.push({internalOnly:true})">+ 添加内部联系人</button>
      <ReMobileProjectDossier v-model="draftDossier" :rooms="editing?undefined:draftRooms" editable @update:rooms="draftRooms=$event" />
      <ReMobileModelEditor v-model="draftModel" :buildings="draftDossier.buildings"/>
      <view class="sheet-footer-bar">
        <button class="u-btn outline" @click="closeProjectSheet">取消</button>
        <button class="u-btn primary" :loading="savingProject" :disabled="savingProject" @click="submitNewProject">保存项目</button>
      </view>
    </view>

    <view v-if="matchMode" class="opp-bar">
      <picker mode="selector" :range="opportunityLabels" @change="onSelectOppPicker">
        <view class="opp-picker">
          <text>当前服务客户：{{ selectedOpportunityLabel || "点击选择客户" }}</text>
        </view>
      </picker>
    </view>

    <template v-if="!showCreateSheet && routeIntent!=='create'">
    <view v-if="projectLeaf==='list' && !(detailView)" class="project-search"><input v-model="projectSearch" confirm-type="search" placeholder="按项目、城市或区域搜索" @confirm="searchProjects"/><button size="mini" @click="searchProjects">搜索</button></view>
    <scroll-view v-if="!(detailView)" scroll-x :show-scrollbar="false" class="proj-tabs">
      <view
        v-for="p in projects"
        :key="p.id"
        class="proj-pill"
        :class="{ active: selectedProjectId === p.id }"
        @click="selectProject(p.id)"
      >
        <text>{{ p.projectName }}</text>
        <text class="mode-tag">{{ p.saleMode === "AGENCY" ? "代理" : "自营" }}</text>
      </view>
    </scroll-view>

    <button v-if="moreProjects && projectLeaf==='list'" size="mini" @click="loadMore">更多项目</button>
    <text v-if="!activeProject && !projects.length" class="unit-meta">{{ projectSearch ? "没有符合当前筛选条件的项目" : "当前可查看范围内尚未登记项目" }}</text>
    <button v-if="!projects.length && projectSearch" size="mini" @click="projectSearch='';searchProjects()">清除筛选</button>
    <view v-if="activeProject" class="proj-hero-card">
      <view class="proj-hero-head">
        <view class="proj-hero-title-wrap">
          <text class="proj-hero-name">{{ activeProject.projectName }}</text>
          <text class="proj-status-pill">{{ activeProject.saleMode === "AGENCY" ? "代理在售" : "自营在售" }}</text>
        </view>
        <button v-if="!snapshotOnly && hasReAction('unit')" class="proj-edit-btn" @click="editProject">编辑资料</button>
      </view>

      <view class="proj-meta-box">
        <view v-if="activeProject.filingContactName || activeProject.filingContactPhone" class="proj-meta-row">
          <text class="proj-meta-key">报备对接</text>
          <text class="proj-meta-val strong">{{ activeProject.filingContactName || '-' }}{{ activeProject.filingContactPhone ? ` · ${activeProject.filingContactPhone}` : '' }}</text>
        </view>
        <view class="proj-meta-row">
          <text class="proj-meta-key">物业接待</text>
          <text class="proj-meta-val">{{activeProject.propertyCompany || '物业公司待补'}} · {{activeProject.businessHours || '接待时间待补'}}</text>
        </view>
        <view v-for="c in activeProject.contacts || []" :key="c.name" class="proj-meta-row">
          <text class="proj-meta-key">{{c.role}}</text>
          <text class="proj-meta-val">{{c.name}} · {{c.phone}}</text>
        </view>
        <template v-if="fromCityMap && projectLeaf==='list'">
          <view v-if="activeProject.address || activeProject.district" class="proj-meta-row">
            <text class="proj-meta-key">项目位置</text>
            <text class="proj-meta-val">{{[activeProject.city,activeProject.district,activeProject.address].filter(Boolean).join(' · ')}}</text>
          </view>
          <view v-if="activeProject.developerName" class="proj-meta-row">
            <text class="proj-meta-key">开发企业</text>
            <text class="proj-meta-val">{{activeProject.developerName}}</text>
          </view>
          <view v-if="activeProject.salesOfficeAddress" class="proj-meta-row">
            <text class="proj-meta-key">售楼处址</text>
            <text class="proj-meta-val">{{activeProject.salesOfficeAddress}}</text>
          </view>
        </template>
      </view>

      <ReProjectLedgerEntry v-if="!snapshotOnly && !matchMode" :key="activeProject.id" :project="activeProject" @saved="refreshLedgerEntry"/>
      <ReMobileProjectDossier v-if="activeProject.dossier && projectLeaf==='list'" :model-value="activeProject.dossier"/>
      <ReMobileModel v-if="activeProject.sandtable && projectLeaf==='materials'" :key="activeProject.id" :model="activeProject.sandtable" :buildings="activeProject.dossier?.buildings" @building="showBuildingRooms"/>
      <text v-else-if="projectLeaf==='materials'" class="unit-meta" style="margin-top:10px">本项目尚未发布 3D 沙盘</text>
      <button v-if="building" class="proj-filter-chip" style="margin-top:10px" @click="building=''">当前楼栋：{{building}} · 点击显示全部</button>
    </view>
    <view v-if="matchMode && !snapshotOnly" class="ai-box">
      <button size="mini" class="project-primary" type="primary" @click="runAiMatch">AI 智能选房推荐</button>
      <button size="mini" type="default" style="margin-left: 12rpx" @click="runAutoRecommend">触发 Top-3 补问</button>
      <input v-if="selectedRoomIds.length" v-model="recipientLast4" type="number" maxlength="4" placeholder="受邀客户手机号后四位" />
      <button v-if="selectedRoomIds.length" size="mini" :disabled="matchBusy" @click="createShare">分享已选 {{ selectedRoomIds.length }} 套</button>
      <view v-if="shareToken" class="share-tip"><text selectable>{{ shareToken }}</text><button size="mini" @click="copyShare">复制链接</button><button size="mini" @click="revokeShare">撤回此分享</button></view>
      <view v-if="autoRecQuestions.length > 0" class="ai-summary">
        <text class="ai-title">建议先追问补齐：{{ autoRecQuestions.join("；") }}</text>
      </view>
      <view v-if="aiResult" class="ai-summary">
        <text class="ai-title">{{ aiResult.summary }}</text>
        <view v-for="item in aiResult.candidates" :key="item.unit.id" class="ai-item">
          <text class="unit-name">{{ item.projectName }} · {{ item.unit.unitLabel }} · {{ formatExactMoney(item.unit.totalPrice) }}</text>
          <text class="reason">{{ item.matchReason }}</text>
          <text class="reason">房态核验 · {{ (item.unit.lastVerifiedAt || '').replace('T',' ') }}</text>
          <button size="mini" @click="toggleRoom(item.unit.id)">{{selectedRoomIds.includes(item.unit.id) ? '移出分享' : '加入分享'}}</button>
        </view>
      </view>
    </view>

    <ReMobileFloorPlans
      v-if="activeProject && !matchMode && projectLeaf !== 'materials' && !snapshotOnly"
      :project-id="activeProject.id"
      :project-name="activeProject.projectName"
      @filter-layout="(layout) => { roomSearch = layout; onlySale = true; if (detailView && projectLeaf === 'list') openMode('inventory'); }"
    />

    <view v-if="!matchMode && projectLeaf!=='materials' && !(detailView && projectLeaf==='list')" class="unit-list">
      <text v-if="fromCityMap && projectLeaf==='inventory' && projectListReady && !units.length" class="unit-meta">本项目尚未登记房号。</text>
      <view v-if="linkedRoom && selectedProjectId===routeProject"><text class="unit-meta">{{linkedRoomIssue || "当前显示提醒关联的房号"}}</text><button size="mini" @click="openAllProjectRooms">查看本项目全部房号</button></view>
      <view v-else-if="units.length" class="room-toolbar">
        <input v-model="roomSearch" class="room-search-input" placeholder="查房号、楼栋或户型" />
        <button v-if="projectLeaf==='inventory' || !fromCityMap" class="room-sale-toggle" :class="{ active: onlySale }" @click="onlySale=!onlySale">
          {{ onlySale ? `仅看可售(${availableRooms.length})` : `全部房源(${units.length})` }}
        </button>
      </view>
      <view v-for="u in displayedRooms.slice(0,roomLimit)" :key="u.id" class="unit-card">
        <view class="unit-top">
          <view class="unit-title-group">
            <text class="unit-code">{{ u.unitLabel }}</text>
            <text class="unit-layout-pill">{{ u.layoutText || "住宅" }}</text>
          </view>
          <text v-if="u.externalConflictFlag" class="unit-status-pill conflict">外部冲突</text>
          <text v-else-if="u.unitStatus==='AVAILABLE' && !saleableRoom(u,activeProject)" class="unit-status-pill stale">待复核</text>
          <text v-else class="unit-status-pill" :class="{saleable:u.unitStatus==='AVAILABLE'}">{{formatField(u.unitStatus)}}</text>
        </view>

        <view class="unit-price-row">
          <view class="unit-price-main">
            <text class="unit-price-num">{{ u.totalPrice ? (Number(u.totalPrice) / 10000).toFixed(2).replace(/\.00$/, "") : "-" }}</text>
            <text v-if="u.totalPrice" class="unit-price-unit">万</text>
          </view>
          <view class="unit-specs-pills">
            <text class="unit-spec-chip">{{ u.areaSqm == null ? "面积待补" : `建面 ${u.areaSqm}㎡` }}</text>
            <text v-if="u.totalPrice && u.areaSqm" class="unit-spec-chip">约 {{ Math.round(Number(u.totalPrice) / Number(u.areaSqm)).toLocaleString() }}元/㎡</text>
          </view>
        </view>

        <view v-if="u.measurements?.interiorArea != null || u.measurements?.clearHeight || u.measurements?.registryNo || u.measurements?.titleRestriction" class="unit-extra-meta">
          <text v-if="u.measurements?.interiorArea != null" class="unit-sub-meta">套内 {{u.measurements.interiorArea}} ㎡ · 公摊 {{u.measurements.sharedArea ?? "待核"}} ㎡</text>
          <text v-if="u.measurements?.clearHeight" class="unit-sub-meta">层高 {{u.measurements.clearHeight}} 米</text>
          <text v-if="u.measurements?.registryNo || u.measurements?.titleRestriction" class="unit-sub-meta">{{u.measurements.registryNo}} {{u.measurements.titleRestriction}}</text>
        </view>
        <text v-if="u.externalConflictFlag" class="conflict-warn">外联冲突：{{ u.conflictNote || "暂停认购" }}</text>

        <view class="unit-dossier-toggle" @click="readRoom(u)">
          <text class="unit-dossier-link">{{ inspectedRoomId === u.id ? "收起交付与产权详情 ▴" : "查看交付与产权详情 ▾" }}</text>
        </view>
        <view v-if="inspectedRoomId === u.id" class="unit-dossier-box">
          <text v-if="roomDetailsIssue" class="conflict-warn">{{ roomDetailsIssue }}</text>
          <view v-else-if="roomDetails" v-for="item in roomDossierRows(activeProject?.dossier,roomDetails)" :key="item.label" class="unit-dossier-row">
            <text class="ud-key">{{ item.label }}</text>
            <text class="ud-val">{{ item.value }}</text>
          </view>
          <text v-else class="unit-sub-meta">正在读取交付资料…</text>
        </view>

        <button v-if="!snapshotOnly && hasReAction('unit') && (u.externalConflictFlag || (u.unitStatus==='AVAILABLE' && !saleableRoom(u,activeProject)))" class="unit-verify-btn" @click="startVerification(u)">核验房态</button>
        <view v-if="!snapshotOnly && verificationRoom?.id === u.id" class="verification-form">
          <text>案场核实的房态</text>
          <radio-group @change="verificationStatus = $event.detail.value">
            <label v-for="status in roomVerificationChoices(verificationRoom.unitStatus)" :key="status">
              <radio :value="status" :checked="verificationStatus === status"/>{{ formatField(status) }}
            </label>
          </radio-group>
          <textarea v-model="verificationEvidence" :maxlength="500" placeholder="填写销控单号、接收时间及确认内容" />
          <button size="mini" @click="verificationRoom=undefined">取消</button>
          <button size="mini" class="project-primary" type="primary" :disabled="verifying || !verificationStatus || !verificationEvidence.trim()" @click="submitVerification">提交核验</button>
        </view>

        <view class="unit-action-bar">
          <button class="u-btn outline" @click="openQuoteSheet(u)">算价报价单</button>
          <template v-if="!snapshotOnly && hasReAction('trade') && saleableRoom(u,activeProject)">
            <button class="u-btn soft" @click="handleHold(u.id)">发起锁房</button>
            <button class="u-btn primary" @click="openQuote(u.id)">为此房报价</button>
          </template>
        </view>
      </view>
      <button v-if="displayedRooms.length>roomLimit" class="more-rooms-btn" @click="roomLimit+=50">加载更多房号（已显示 {{ roomLimit }} / {{ displayedRooms.length }} 套）</button>
    </view>
    </template>
    </template>
    <ReMobileQuoteSheet
      v-model:visible="quoteSheetVisible"
      :project-name="activeProject?.projectName"
      :unit-label="quoteSheetUnit?.unitLabel"
      :area-sqm="quoteSheetUnit?.areaSqm"
      :total-price="quoteSheetUnit?.totalPrice"
    />
  </view>
</template>

<script setup lang="ts">
import { useEstatePageAccess } from "../../utils/re-page-access";
import ReAccessNotice from "../../components/real-estate/ReAccessNotice.vue";
import ReMobileQuoteSheet from "../../components/real-estate/ReMobileQuoteSheet.vue";
import { resolveActiveReUserIdentity, loadReOfflineSnapshot, saveOfflineRoomList, isOfflineNetworkError } from "../../utils/re-offline-cache";
import {operationId} from "../../api/industry";
import {formatField} from "../../utils/re-queues";
import {mapPoint, applyCommunity, clearPickForChangedCity, createPlaceSearch, emptyPlaceSearch, type Place, type MapPoint, type PickedLocation} from "../../utils/re-project-location";
import {cityViewportCenter} from "../../../../shared/real-estate/city-viewports";
import {DEFAULT_PROJECT_CITY, DEFAULT_MAP_ZOOM} from "../../../../shared/real-estate/map-location";
import {isCityMapEntry,mapReturnQuery,mapRouteText,readMapReturn,type MapReturnState} from "../../utils/re-city-map";
import {apiGetReProject} from "../../api/real-estate";
import { onLoad, onShow, onHide, onBackPress } from "@dcloudio/uni-app";
import { emptyDossier, inventoryStamp, roomDossierRows, roomVerificationChoices, saleableRoom, type Sandtable, type OpeningRoom, type ProjectContact, type ProjectInventory, type UnitEffectiveInfo } from "../../../../shared/real-estate/project";
import { estateAccessDenied, estateViewScope, hasReAction, mobileWorkUrl } from "../../utils/re-navigation";
import { request } from "../../utils/request";
import ReMobileModel from "../../components/real-estate/ReMobileModel.vue";
import ReProjectLedgerEntry from "../../components/real-estate/ReProjectLedgerEntry.vue";
import ReMobileModelEditor from "../../components/real-estate/ReMobileModelEditor.vue";
import ReMobileProjectDossier from "../../components/real-estate/ReMobileProjectDossier.vue";
import ReMobileFloorPlans from "../../components/real-estate/ReMobileFloorPlans.vue";
import ReMobileNav from "../../components/real-estate/ReMobileNav.vue";
import ReCityProjectMap from "../../components/real-estate/ReCityProjectMap.vue";
// #ifdef H5 || APP-PLUS
import ReLocationMap from "../../components/real-estate/ReLocationMap.vue";
// #endif
import { computed, onMounted, onBeforeUnmount, reactive, ref, watch } from "vue";
import {
  apiCreateOrUpdateReProject,
  apiDisplayCoordinate,
  apiCreateReShareGrant,
  apiListRealEstateOpportunities,
  apiListReProjects,
  apiListReProjectUnits,
  apiMatchReAiUnits,
  apiRequestReUnitHold,
  apiReverseReGeocode,
  apiSearchReCommunities,
  apiTriggerReAutoRecommend
} from "../../api/real-estate";

const projects = ref<any[]>([]);
const snapshotOnly = ref(false);
const snapshotAt=ref("");
function showOfflineRooms(id?:number) {
  if(linkedRoom.value && (!id || id===routeProject.value))return false;
  const who=resolveActiveReUserIdentity();
  if (!who) return false;
  const snapshot=loadReOfflineSnapshot(who.tenantId,who.userId);
  if (!snapshot?.projects?.length) return false;
  const selected=id || routeProject.value || snapshot.projects[0].id;
  const found=snapshot.projects.some(p=>p.id===selected);
  if (!found) return false;
  projects.value=snapshot.projects;
  selectedProjectId.value=selected;
  units.value=snapshot.units.filter((r:any)=>r.projectId===selected);
  snapshotOnly.value=true;snapshotAt.value=(snapshot.projectSavedAt?.[String(selected)] || snapshot.savedAt).slice(0,16).replace("T"," ");
  return true;
}
const archiveView=ref(false);
const detailView=computed(()=>fromCityMap.value && !archiveView.value && !!routeProject.value);
const legacyMap=ref(false);
const mapEntry=ref(true), mapVisible=ref(false), fromCityMap=ref(false);
const mapContext=ref<MapReturnState>(readMapReturn()),routeIntent=ref("");
const selectedProjectId = ref<number | undefined>(undefined);
const units = ref<any[]>([]);
const roomSearch=ref("");
const roomLimit=ref(50);
watch([roomSearch,selectedProjectId],()=>{roomLimit.value=50;});
const syncIssue = ref("");
const loadIssue = ref("");
const dataIssue = ref("");
const projectListReady = ref(false);
const inspectedRoomId = ref<number>();
const roomDetails = ref<UnitEffectiveInfo>();
const roomDetailsIssue = ref("");
let roomRead = 0;
const quoteSheetVisible = ref(false);
const quoteSheetUnit = ref<any>(null);
function openQuoteSheet(u: any) {
  quoteSheetUnit.value = u;
  quoteSheetVisible.value = true;
}

async function readRoom(unit: {id:number; projectId:number; phaseCode?:string; buildingCode:string; unitLabel:string}) {
  const generation = ++roomRead;
  inspectedRoomId.value = inspectedRoomId.value === unit.id ? undefined : unit.id;
  roomDetails.value = undefined;
  roomDetailsIssue.value = "";
  if (!inspectedRoomId.value) return;
  try {
    const details = await request<UnitEffectiveInfo>({url:"/api/real-estate/projects/"+unit.projectId+"/effective-info",params:{
      phaseCode:unit.phaseCode, buildingCode:unit.buildingCode, unitLabel:unit.unitLabel
    }});
    if (generation === roomRead) roomDetails.value = details;
  } catch (error:any) { if (generation === roomRead) roomDetailsIssue.value = error?.message || "交付资料读取失败"; }
}
const verificationRoom = ref<{id:number; projectId:number; version:number; unitStatus:string}>();
const verificationEvidence = ref("");
const verificationStatus = ref("");
const verifying = ref(false);

function startVerification(unit: NonNullable<typeof verificationRoom.value>) {
  verificationRoom.value = unit;
  const choices = roomVerificationChoices(unit.unitStatus);
  verificationStatus.value = choices.length === 1 ? choices[0] : "";
  verificationEvidence.value = "";
}
async function submitVerification() {
  const unit = verificationRoom.value;
  if (!unit || !verificationStatus.value || !verificationEvidence.value.trim() || verifying.value) return;
  verifying.value = true;
  try {
    await request({
      url: "/api/real-estate/units/" + unit.id + "/resolve-conflict", method: "POST",
      data: { expectedVersion: unit.version, verifiedStatus: verificationStatus.value, evidence: verificationEvidence.value.trim() }
    });
    verificationRoom.value = undefined;
    if (selectedProjectId.value === unit.projectId) await selectProject(unit.projectId);
    uni.showToast({title:"房态已核验",icon:"success"});
  } catch (error:any) {
    uni.showToast({title:error?.message || "提交失败，请刷新房态核对",icon:"none"});
  } finally { verifying.value = false; }
}
const aiResult = ref<any>(null);
const autoRecQuestions = ref<string[]>([]);
const shareToken = ref("");
const shareId = ref<number>();
const selectedRoomIds = ref<number[]>([]);
const recipientLast4 = ref("");
const matchBusy = ref(false);
let matchGeneration = 0;
const defaultOppId = ref<number | undefined>(undefined);
const opportunities = ref<any[]>([]);

watch([() => defaultOppId.value, () => selectedProjectId.value], () => {
  matchGeneration++; aiResult.value = null; matchBusy.value = false; selectedRoomIds.value = [];
  shareToken.value = ""; shareId.value = undefined; recipientLast4.value = ""; autoRecQuestions.value = [];
});
const opportunityLabels = computed(() => opportunities.value.map((o) => `${o.opportunityCode} · ${o.title}`));
const selectedOpportunityLabel = computed(() => {
  const o = opportunities.value.find((x) => x.id === defaultOppId.value);
  return o ? `${o.opportunityCode} · ${o.title}` : "";
});

function onSelectOppPicker(e: any) {
  const idx = Number(e?.detail?.value);
  if (opportunities.value[idx]) defaultOppId.value = opportunities.value[idx].id;
}

function formatExactMoney(yuan?: number | null): string {
  if (yuan == null || !Number.isFinite(Number(yuan))) return "待核实";
  const num = Number(yuan);
  // The Android app's JS engine may ignore locale formatting options.
  const [whole, fraction] = num.toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const exact = fraction === "00" ? grouped : `${grouped}.${fraction}`;
  if (Math.abs(num) >= 10000) {
    const wan = Number((num / 10000).toFixed(2));
    return `¥${exact}（${wan} 万元）`;
  }
  return `¥${exact}`;
}

function go(url: string) {
  uni.redirectTo({ url });
}

const showCreateSheet = ref(false);
const editing=ref<any>();
const projectLeaf=ref("list"), projectSearch=ref(""), moreProjects=ref(false);
const matchMode=computed(()=>["recommendations","shares"].includes(projectLeaf.value));
const mobileModes=computed(()=>[
  {key:"list",label:"楼盘资料"},{key:"inventory",label:"查房号"},{key:"nearby",label:"地图周边"},{key:"materials",label:"三维沙盘"},
  ...(hasReAction("ai")?[{key:"recommendations",label:"智能选房"}]:[])
]);
const detailModes=[{key:"list",label:"项目资料"},{key:"inventory",label:"楼栋房号"},{key:"materials",label:"3D 沙盘"},{key:"nearby",label:"周边配套"}];
const detailTitle=computed(()=>detailModes.find(s=>s.key===projectLeaf.value)?.label || "项目资料");
function openMapSubpage(url:string){
  // App-Plus treats every instance matching a cold-start path as the launch page on back.
  // Replacing that view and carrying the map state also keeps repeated drilldowns at one stack depth.
  // #ifdef APP-PLUS
  uni.redirectTo({url});
  // #endif
  // #ifndef APP-PLUS
  uni.navigateTo({url});
  // #endif
}
function openFromCityMap(leaf:string,id:number,state:MapReturnState){
  if(leaf==="nearby")leaf="list";
  let url=mobileWorkUrl("projects",leaf,id)+"&fromMap=1&"+mapReturnQuery(state);
  if(leaf==="inventory" && state.preview){
    if(state.preview.roomId)url+="&unitId="+state.preview.roomId;
    if(state.preview.building)url+="&building="+encodeURIComponent(state.preview.building);
    if(state.preview.saleableOnly)url+="&saleable=1";
  }
  openMapSubpage(url);
}
function openCityArchive(state:MapReturnState){openMapSubpage(mobileWorkUrl("projects","list")+"&view=archive&fromMap=1&"+mapReturnQuery(state));}
function startCityProject(state:MapReturnState){openMapSubpage(mobileWorkUrl("projects","list")+"&intent=create&fromMap=1&"+mapReturnQuery(state));}
function backToCityMap(state=mapContext.value) {
  // #ifndef APP-PLUS
  const pages=getCurrentPages(),previous=pages[pages.length-2] as any;
  if(previous?.route==="pages/real-estate/projects" && isCityMapEntry(previous.options || previous.$page?.options)){
    uni.navigateBack();return;
  }
  // #endif
  uni.redirectTo({url:mobileWorkUrl("projects","list")+"&"+mapReturnQuery(state)});
}
// #ifdef APP-PLUS
onBackPress(()=>{
  if(!fromCityMap.value)return false;
  backToCityMap();return true;
});
// #endif
function openMode(leaf:string){
  if(leaf==="nearby"){
    const state={...mapContext.value,city:activeProject.value?.city || mapContext.value.city,focusId:selectedProjectId.value,view:undefined,listOpen:true,preview:{tab:"nearby" as const,building:"",roomKeyword:"",saleableOnly:true}};
    uni.navigateTo({url:mobileWorkUrl("projects","list")+"&"+mapReturnQuery(state)});
    return;
  }
  if(fromCityMap.value && routeProject.value){
    if(leaf!==projectLeaf.value)uni.redirectTo({url:mobileWorkUrl("projects",leaf,routeProject.value)+"&fromMap=1&"+mapReturnQuery(mapContext.value)});
  }else projectLeaf.value=leaf;
}
let listGeneration=0;
async function searchProjects(){
  const generation=++listGeneration;
  try{
    const found=await apiListReProjects({keyword:projectSearch.value.trim(),size:50,includeInternalContacts:hasReAction("unit")});
    if(generation!==listGeneration)return;
    projects.value=found;moreProjects.value=found.length===50;
    if(found.length)await selectProject(found[0].id);
    else {selectedProjectId.value=undefined;units.value=[];}
  }catch(e:any){uni.showToast({title:e.message || "项目搜索失败",icon:"none"});}
}
async function loadMore(){
  const last=projects.value[projects.value.length-1];if(!last)return;
  const generation=listGeneration;
  const next=await apiListReProjects({keyword:projectSearch.value.trim(),beforeId:last.id,size:50,includeInternalContacts:hasReAction("unit")});
  if(generation===listGeneration){projects.value.push(...next.filter(r=>!projects.value.some(p=>p.id===r.id)));moreProjects.value=next.length===50;}
}
const communityKeyword = ref("");
const placeSearch = ref(emptyPlaceSearch());
const communityLookup = createPlaceSearch(apiSearchReCommunities, state=>{placeSearch.value=state;});
const hasOsmResults = computed(()=>placeSearch.value.items.some(p=>p.source?.startsWith("OSM")));
const osmCredit="https://www.openstreetmap.org/copyright";
function osmSource(url?:string|null) {return !!url && /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+\/?$/.test(url);}
function openMapSource(url?:string|null) {
  if (!url || (url!==osmCredit && !osmSource(url))) return;
  // #ifdef H5
  window.open(url,"_blank","noopener,noreferrer");
  // #endif
  // #ifdef APP-PLUS
  plus.runtime.openURL(url);
  // #endif
  // #ifdef MP
  uni.setClipboardData({data:url});
  // #endif
}
const locationNotice=ref(""),mapPreparing=ref(false);
const pickerStart=ref<MapPoint|null>(null),pendingPoint=ref<MapPoint|null>(null);
const pickerZoom=ref(DEFAULT_MAP_ZOOM);
let draftGeneration=0, locationGeneration=0;
let pickedLocation:PickedLocation|undefined;
const projectStages:Record<string,string>={PRE_SALE:"待售",ON_SALE:"在售",PAUSED:"停售",SOLD_OUT:"售罄"};
const newProj = reactive({
  saleMode:"SELF_MANAGED",saleStatus:"ON_SALE", projectCode: "",
  projectName: "",
  city: DEFAULT_PROJECT_CITY,
  district: "",
  address: "",
  salesOfficeAddress: "",
  longitude: undefined as number | undefined,
  latitude: undefined as number | undefined,
  coordSystem: "GCJ02"
});
watch([communityKeyword,()=>newProj.city],()=>{
  communityLookup.clear();
  cancelMapPoint();
  locationNotice.value="";
},{flush:"sync"});
watch(()=>newProj.city,()=>{
  if(clearPickForChangedCity(newProj,pickedLocation)){
    pickedLocation=undefined;
    locationNotice.value="已切换项目城市，请重新确认楼盘位置。";
  }
},{flush:"sync"});

const draftDossier=ref(emptyDossier()), draftModel=ref<Sandtable|null>(null),draftRooms=ref<OpeningRoom[]>([]),draftContacts=ref<ProjectContact[]>([]);
const other=reactive({filingContactName:"",filingContactPhone:"",registeredName:"",developerName:"",agencyName:"",propertyCompany:"",businessHours:"",receivingLegalEntity:""}),savingProject=ref(false);
const onlySale=ref(false),building=ref(""),routeProject=ref<number>(),linkedRoom=ref<number>();
const linkedRoomIssue=ref("");
let focusedOpenedFor:number|undefined;
function openAllProjectRooms() {
  if(selectedProjectId.value)uni.redirectTo({url:mobileWorkUrl("projects","inventory",selectedProjectId.value)});
}
const activeProject=computed(()=>projects.value.find(p=>p.id===selectedProjectId.value));
const availableRooms=computed(()=>units.value.filter(u=>saleableRoom(u,activeProject.value)));
const displayedRooms=computed(()=>(onlySale.value?availableRooms.value:units.value).filter(u=>
  (!building.value || u.buildingCode===building.value) &&
  (!roomSearch.value.trim() || [u.unitLabel,u.roomNo,u.layoutText,u.buildingCode].some(v=>v?.includes(roomSearch.value.trim()))) &&
  (projectLeaf.value!=="checks" || u.externalConflictFlag || (u.unitStatus==="AVAILABLE" && !saleableRoom(u,activeProject.value)))
));
function showBuildingRooms(code:string){
  if(fromCityMap.value && routeProject.value){uni.redirectTo({url:mobileWorkUrl("projects","inventory",routeProject.value)+"&fromMap=1&saleable=1&building="+encodeURIComponent(code)+"&"+mapReturnQuery(mapContext.value)});return;}
  projectLeaf.value="inventory";building.value=code;onlySale.value=true;
}
onLoad(params=>{
  // App-Plus keeps encoded navigation query values. H5 has already decoded them.
  let encoded=false;
  // #ifdef APP-PLUS
  encoded=true;
  // #endif
  legacyMap.value=params?.page==="map";archiveView.value=params?.view==="archive";mapEntry.value=isCityMapEntry(params);mapContext.value=readMapReturn(params,encoded);fromCityMap.value=params?.fromMap==="1";routeIntent.value=String(params?.intent || "");
  projectLeaf.value=mapEntry.value?"list":String(params?.page || "list");
  if(Number(params?.recordId)>0 && params?.domain==="projects")routeProject.value=Number(params.recordId);
  if(projectLeaf.value==="inventory"){
    if(Number.isSafeInteger(Number(params?.unitId)) && Number(params?.unitId)>0)linkedRoom.value=Number(params?.unitId);
    onlySale.value=params?.saleable==="1";building.value=mapRouteText(params?.building,encoded);
  }
});
async function refreshLedgerEntry(){
  const id=selectedProjectId.value;if(!id)return;
  try{const updated=await apiGetReProject(id,hasReAction("unit"),true);
    if(selectedProjectId.value!==id)return;const index=projects.value.findIndex(p=>p.id===id);
    if(index>=0)projects.value.splice(index,1,updated);
    await selectProject(id);
  }catch(e:any){syncIssue.value=e?.message || "已保存，重新读取楼盘时网络中断";}
}
async function editProject(){
  if(!activeProject.value)return;
  const projectId=activeProject.value.id, current=resetDraftLocation();
  try {
    const p=await apiGetReProject(projectId,true);
    if(current!==draftGeneration || selectedProjectId.value!==projectId)return;
    editing.value=p;
    for(const key of Object.keys(newProj)) (newProj as any)[key]=p[key] ?? (key==="latitude" || key==="longitude"?undefined:"");
    for(const key of Object.keys(other)) (other as any)[key]=p[key] || "";
    draftDossier.value=p.dossier || emptyDossier();draftModel.value=p.sandtable;draftContacts.value=p.contacts || [];draftRooms.value=[];showCreateSheet.value=true;
  } catch(e:any){if(current===draftGeneration)uni.showToast({title:e.message || "未能读取楼盘",icon:"none"});}
}
function cancelMapPoint() {
  ++locationGeneration;
  mapPreparing.value=false; pickerStart.value=null; pendingPoint.value=null;
}
function resetDraftLocation() {
  pickedLocation=undefined;
  communityKeyword.value="";communityLookup.clear();
  cancelMapPoint();locationNotice.value="";
  return ++draftGeneration;
}
function closeProjectSheet(saved=false) {
  resetDraftLocation();showCreateSheet.value=false;
  if(fromCityMap.value && routeIntent.value==="create" && saved!==true)backToCityMap();
}
function openNewProjectSheet(initialCity?:unknown) {
  resetDraftLocation();
  editing.value=undefined;
  draftDossier.value=emptyDossier();draftModel.value=null;draftRooms.value=[];draftContacts.value=[];
  Object.assign(other,{filingContactName:"",filingContactPhone:"",registeredName:"",developerName:"",agencyName:"",propertyCompany:"",businessHours:"",receivingLegalEntity:""});
  Object.assign(newProj, {
    saleMode:"SELF_MANAGED",saleStatus:"ON_SALE",projectCode: `PRJ-${operationId().slice(0,12).toUpperCase()}`,
    projectName: "",
    city: typeof initialCity==="string" && initialCity.trim()?initialCity:DEFAULT_PROJECT_CITY,
    district: "",
    address: "",
    salesOfficeAddress: "",
    longitude: undefined,
    latitude: undefined,
    coordSystem: "GCJ02"
  });
  showCreateSheet.value = true;
}

function searchCommunities() {
  cancelMapPoint(); locationNotice.value="";
  return communityLookup.search(communityKeyword.value,newProj.city);
}

function pickCommunity(item:Place) {
  if(!placeSearch.value.items.includes(item))return;
  cancelMapPoint();communityLookup.clear();
  pickedLocation=applyCommunity(newProj,item,!!editing.value);
  const hasPoint=!!item.coordSystem && !!mapPoint(item.longitude,item.latitude);
  let hint="请核对楼盘地址和位置。";
  if(!hasPoint)hint="该结果未提供位置，可在地图上选点。";
  else if(!item.address)hint="地图未提供街道门牌，请核对或填写楼盘地址。";
  locationNotice.value="已选“"+item.name+"”"+(item.positionPrecision?"（"+item.positionPrecision+"）":"")+"。"+hint;
}
async function pickerCenter(target:string) {
  const existing=mapPoint(newProj.longitude,newProj.latitude);
  if(!existing){
    const center=cityViewportCenter(newProj.city,target);
    pickerZoom.value=center ? DEFAULT_MAP_ZOOM : 4;
    return center ?? {lng:104,lat:35};
  }
  pickerZoom.value=DEFAULT_MAP_ZOOM;
  const source=newProj.coordSystem || "GCJ02";
  if(source===target || (source==="CGCS2000" && target==="WGS84"))return existing;
  const point=await apiDisplayCoordinate(existing,source,target);
  const displayed=mapPoint(point?.lng,point?.lat);
  if(!displayed)throw new Error("无法读取原有楼盘坐标");
  return displayed;
}
async function chooseMapLocation() {
  cancelMapPoint();communityLookup.clear();locationNotice.value="";
  const current=locationGeneration;
  mapPreparing.value=true;
  try{
    // #ifdef H5 || APP-PLUS
    const start=await pickerCenter("WGS84");
    if(current===locationGeneration)pickerStart.value=start;
    // #endif
    // #ifdef MP
    const nativeStart=await pickerCenter("GCJ02");
    if(current!==locationGeneration)return;
    uni.chooseLocation({
      longitude:nativeStart.lng, latitude:nativeStart.lat,
      success:res=>{
        const point=mapPoint(res.longitude,res.latitude);
        if(current===locationGeneration && point)void setMapLocation(point,"GCJ02",res.address,res.name);
      },
      fail:err=>{
        if(current===locationGeneration && !/cancel/i.test(err.errMsg))locationNotice.value="地图暂时无法打开，可以重新选点或搜索小区。";
      }
    });
    // #endif
  }catch{
    if(current===locationGeneration)locationNotice.value="未能读取当前楼盘的地图位置。请检查网络后重试。";
  }finally{
    if(current===locationGeneration)mapPreparing.value=false;
  }
}
function confirmMapPoint(){
  if(pickerStart.value && pendingPoint.value)void setMapLocation(pendingPoint.value,"WGS84");
}
async function setMapLocation(point:MapPoint,system:string,address?:string,name?:string){
  cancelMapPoint();const current=locationGeneration;
  const previousAddress=newProj.address;
  const selected:PickedLocation={city:newProj.city,point,address:address && address!==previousAddress?address:undefined};
  pickedLocation=selected;
  newProj.longitude=point.lng;newProj.latitude=point.lat;newProj.coordSystem=system;
  if(address)newProj.address=address;
  if(!newProj.projectName && name)newProj.projectName=name;
  const prior={address:newProj.address,district:newProj.district,projectName:newProj.projectName};
  locationNotice.value="位置已选，正在查找对应地址…";
  try {
    const rev=await apiReverseReGeocode(point.lng,point.lat,system);
    if(current!==locationGeneration)return;
    if(rev?.address && !address && prior.address===newProj.address && rev.address!==newProj.address){newProj.address=rev.address;selected.address=rev.address;}
    if(rev?.district && prior.district===newProj.district && rev.district!==newProj.district){newProj.district=rev.district;selected.district=rev.district;}
    if(rev?.communityName && !prior.projectName && !newProj.projectName)newProj.projectName=rev.communityName;
    if(rev?.city){selected.city=rev.city;newProj.city=rev.city;}
    locationNotice.value=rev?.address || address ? "位置已选，请核对楼盘地址。" : "位置已选，暂未找到对应地址，请核对或手动填写楼盘地址。";
  } catch {
    if(current===locationGeneration)locationNotice.value="位置已选，地址查询未完成。可以直接填写楼盘地址。";
  }
}

async function submitNewProject() {
  if (!newProj.projectName.trim() || !newProj.city.trim()) {
    uni.showToast({ title: "请填写项目名称和城市", icon: "none" });
    return;
  }
  if(savingProject.value)return;
  if(draftRooms.value.some(r=>!r.buildingCode || !r.roomNo || !(Number(r.totalPrice)>0))){uni.showToast({title:"请补齐首批房号、楼栋和总价",icon:"none"});return;}
  savingProject.value=true;
  const draft=draftGeneration;
  try{const saved=await apiCreateOrUpdateReProject({ ...(editing.value || {}), ...newProj,...other,contacts:draftContacts.value,
    registration:{createOnly:!editing.value,expectedVersion:editing.value?.version,dossier:draftDossier.value,model:draftModel.value || undefined,openingUnits:editing.value?undefined:draftRooms.value} });
  if(draft===draftGeneration){selectedProjectId.value=saved.id;if(!archiveView.value)routeProject.value=saved.id;else projectSearch.value=""; closeProjectSheet(true);}
  uni.showToast({ title: "项目已保存", icon: "success" });
  if(fromCityMap.value && routeIntent.value==="create"){
    const state={city:newProj.city,keyword:"",focusId:saved.id,listOpen:true};
    uni.$emit("re-city-project-saved",state);backToCityMap(state);return;
  }
  await loadInitial();
  }catch(e:any){uni.showToast({title:e.message || "保存失败",icon:"none"});}finally{savingProject.value=false;}
}

let supplementaryGeneration=0;
async function loadInitial() {
  loadIssue.value = "";
  dataIssue.value = "";
  const generation=++listGeneration;
  const supplementaryRequest=++supplementaryGeneration;
  try {
    const supplemental=fromCityMap.value?Promise.resolve():apiListRealEstateOpportunities().then(buyers=>{
      if(supplementaryRequest===supplementaryGeneration)opportunities.value=buyers || [];
    }).catch(()=>{if(supplementaryRequest===supplementaryGeneration && matchMode.value)loadIssue.value="客户名单暂未同步。";});
    const detail=detailView.value?routeProject.value:undefined;
    if(fromCityMap.value && routeIntent.value==="create" && !hasReAction("unit"))throw new Error("当前岗位没有新建楼盘权限。");
    const projRes=detail ? [await apiGetReProject(detail,hasReAction("unit"))] : await apiListReProjects({includeInternalContacts:hasReAction("unit"),size:50});
    if(generation!==listGeneration)return;
    snapshotOnly.value=false;
    moreProjects.value=!detail && projRes.length===50;
    if (routeProject.value && !projRes.some(p=>p.id===routeProject.value)) projRes.push(await apiGetReProject(routeProject.value,hasReAction("unit")));
    projects.value=projRes;
    if(fromCityMap.value && routeIntent.value==="create"){
      if(!showCreateSheet.value)openNewProjectSheet(mapContext.value.city);
    }else if(projects.value.length){
      const id=routeProject.value || selectedProjectId.value || projects.value[0].id;
      if(detail && projectLeaf.value!=="inventory")selectedProjectId.value=id;
      else await selectProject(id);
    }
    projectListReady.value=true;
    await supplemental;
  } catch (err: any) {
    if(generation!==listGeneration)return;
    if(isOfflineNetworkError(err) && showOfflineRooms(selectedProjectId.value)) { loadIssue.value="";return; }
    if(err?.statusCode===401 || err?.statusCode===403){projects.value=[];units.value=[];snapshotOnly.value=false;}
    dataIssue.value=err?.message || "项目读取失败";
  }
}

let roomSeq=0;
async function selectProject(projectId: number) {
  const round=++roomSeq;
  if(selectedProjectId.value!==projectId){units.value=[];if(selectedProjectId.value)building.value="";}selectedProjectId.value = projectId;
  const who=resolveActiveReUserIdentity();
  try {
    const target=projectId===routeProject.value ? linkedRoom.value : undefined;
    const result=await apiListReProjectUnits(projectId,target);
    if(round!==roomSeq)return;
    units.value=result || []; snapshotOnly.value=false;
    if(target){
      const row=units.value.find(u=>u.id===target && u.projectId===projectId);
      linkedRoomIssue.value=row ? "" : "这条提醒关联的房号已无法查看";
      if(row && focusedOpenedFor!==target){focusedOpenedFor=target;void readRoom(row);}
      return;
    }
    const now=resolveActiveReUserIdentity(),project=projects.value.find(p=>p.id===projectId);
    if(project && who && now?.userId===who.userId && now.tenantId===who.tenantId) await saveOfflineRoomList(who.tenantId,who.userId,project,units.value);
  } catch(error) {
    if(round===roomSeq && isOfflineNetworkError(error) && showOfflineRooms(projectId))return;
    throw error;
  }
}

async function handleHold(unitId: number) {
  if (!defaultOppId.value) {
    uni.showToast({ title: "请先建立购房机会再锁房", icon: "none" });
    return;
  }
  try {
    const res = await apiRequestReUnitHold(unitId, defaultOppId.value);
    uni.showToast({
      title: res.requestStatus === "CONFIRMED" ? "锁房成功" : "已提交代理案场回执确认",
      icon: "success"
    });
    if (selectedProjectId.value) await selectProject(selectedProjectId.value);
  } catch (err: any) {
    uni.showToast({ title: err?.message || "锁房失败", icon: "none" });
  }
}

function openQuote(unitId:number){
  const url=mobileWorkUrl("contracts","quotes")+"&intent=quote&unitId="+unitId+"&projectId="+selectedProjectId.value
    +(defaultOppId.value?"&opportunityId="+defaultOppId.value:"");
  uni.navigateTo({url});
}
async function runAiMatch() {
  if (!defaultOppId.value) {
    uni.showToast({ title: "缺少购房机会", icon: "none" });
    return;
  }
  const sequence = ++matchGeneration;
  selectedRoomIds.value = []; aiResult.value = null; matchBusy.value = true;
  try {
    const data = await apiMatchReAiUnits(defaultOppId.value, selectedProjectId.value);
    if (sequence === matchGeneration) aiResult.value = data;
  } catch(e:any) { if(sequence===matchGeneration) uni.showToast({ title:e.message || "推荐失败",icon:"none" }); }
  finally { if (sequence === matchGeneration) matchBusy.value = false; }
}

async function runAutoRecommend() {
  if (!defaultOppId.value) {
    uni.showToast({ title: "缺少购房机会", icon: "none" });
    return;
  }
  const sequence=++matchGeneration; matchBusy.value=true; selectedRoomIds.value=[]; aiResult.value=null;
  try {
    const rec = await apiTriggerReAutoRecommend(defaultOppId.value,"MOBILE_PROJECTS");
    if(sequence!==matchGeneration)return;
    autoRecQuestions.value=rec.followUpQuestions || [];
    aiResult.value={summary:"按家庭需求推荐 · 全部在售项目",candidates:rec.topRecommendations || []};
  } catch(e:any) {if(sequence===matchGeneration)uni.showToast({title:e.message||"推荐失败",icon:"none"});}
  finally {if(sequence===matchGeneration)matchBusy.value=false;}
}

function toggleRoom(id:number) {
  selectedRoomIds.value = selectedRoomIds.value.includes(id) ? selectedRoomIds.value.filter(v=>v!==id) : [...selectedRoomIds.value,id];
}
function shareOrigin(): string {
  let origin = String(import.meta.env.VITE_PUBLIC_CONSOLE_ORIGIN || "").replace(/\/+$/,"");
  // #ifdef H5
  if (!origin) origin = import.meta.env.DEV ? window.location.protocol+"//"+window.location.hostname+":9527" : window.location.origin;
  // #endif
  return origin;
}
async function createShare() {
  if (!defaultOppId.value || !selectedRoomIds.value.length || !/^\d{4}$/.test(recipientLast4.value)) {
    uni.showToast({ title:"请勾选房源并填写受邀客户手机号后四位",icon:"none" }); return;
  }
  const origin=shareOrigin();
  if(!origin) {uni.showToast({title:"请管理员设置对外选房页网址",icon:"none"});return;}
  const generation=matchGeneration;
  matchBusy.value=true;
  try {
    const share=await apiCreateReShareGrant(defaultOppId.value,[...selectedRoomIds.value],recipientLast4.value);
    if(generation!==matchGeneration) return;
    shareToken.value = origin+"/public/re-share/"+encodeURIComponent(share.shareToken); shareId.value=share.id;
  } catch(e:any) {uni.showToast({title:e.message || "分享生成失败",icon:"none"});}
  finally {if(generation===matchGeneration) matchBusy.value=false;}
}
function copyShare() {if(shareToken.value) uni.setClipboardData({data:shareToken.value});}
async function revokeShare() {
  if(!shareId.value)return;
  const target=shareId.value;
  uni.showModal({title:"撤回外客分享",content:"撤回后此链接将无法打开。",success:async r=>{
    if(!r.confirm)return;
    try {await request({url:"/api/real-estate/shares/"+target+"/revoke",method:"POST"}); if(target===shareId.value) {shareToken.value="";shareId.value=undefined;}}
    catch(e:any){uni.showToast({title:e.message || "撤回失败",icon:"none"});}
  }});
}

let timer:ReturnType<typeof setTimeout>|undefined;
let pageVisible=false, refreshing=false;
async function refreshCurrent() {
  if (!pageVisible || estateAccess.value !== "allowed" || refreshing) return;
  clearTimeout(timer);
  refreshing=true;
  try {
    const id=selectedProjectId.value;
    const ids=id?[id]:[];
    for(let i=0;i<ids.length;i+=200){
      const summaries=await request<ProjectInventory[]>({url:"/api/real-estate/inventory-summaries",params:{projectIds:ids.slice(i,i+200).join(",")},silent:true});
      const counts=new Map(summaries.map(row=>[row.projectId,row]));
      const project=projects.value.find(p=>p.id===id), current=counts.get(id || 0);
      if (project && current && selectedProjectId.value===id && inventoryStamp(project.inventory)!==inventoryStamp(current)) {
        if(project.inventory?.projectVersion!==current.projectVersion)Object.assign(project,await apiGetReProject(project.id,hasReAction("unit")));
        if(selectedProjectId.value!==id)return;
        await selectProject(project.id);
        project.inventory=current;
      }
    }
    syncIssue.value="";
  }catch(error:any){
    if(estateAccessDenied(error)){
      units.value=[];projects.value=[];snapshotOnly.value=false;projectListReady.value=false;
      dataIssue.value="当前账号无法查看房态，请重新读取。";return;
    }
    if(isOfflineNetworkError(error))showOfflineRooms(selectedProjectId.value);
    syncIssue.value="房态同步中断，当前显示上次读取的房源。";
  }
  finally{refreshing=false;if(pageVisible)timer=setTimeout(refreshCurrent,syncIssue.value?8000:4000);}
}
function stopRefresh(){pageVisible=false;mapVisible.value=false;clearTimeout(timer);}
const reconnected=(event:{isConnected:boolean})=>{if(event.isConnected && pageVisible && !mapEntry.value && estateAccess.value === "allowed"){if(snapshotOnly.value)void loadInitial();else void refreshCurrent();}};
let lastProjectScope = "";
const {state: estateAccess, check: retryAccess} = useEstatePageAccess("projects", firstOpen => {
  const scope=estateViewScope();
  if(lastProjectScope && scope!==lastProjectScope){
    ++listGeneration;++roomSeq;++roomRead;++supplementaryGeneration;
    projects.value=[];units.value=[];opportunities.value=[];selectedProjectId.value=undefined;
    inspectedRoomId.value=undefined;roomDetails.value=undefined;verificationRoom.value=undefined;
    defaultOppId.value=undefined;projectListReady.value=false;snapshotOnly.value=false;showCreateSheet.value=false;
  }
  lastProjectScope=scope;
  pageVisible=true;mapVisible.value=true;
  if(legacyMap.value){legacyMap.value=false;uni.redirectTo({url:mobileWorkUrl("projects","list")+"&"+mapReturnQuery(mapContext.value)});return;}
  if(mapEntry.value)return;
  if (firstOpen) void loadInitial();
  void refreshCurrent();
}, true);
onHide(stopRefresh);
onMounted(()=>uni.onNetworkStatusChange(reconnected));
onBeforeUnmount(()=>{++supplementaryGeneration;resetDraftLocation();stopRefresh();uni.offNetworkStatusChange(reconnected);});

</script>

<style scoped>
.proj-sections,.project-search{display:flex;gap:6px;align-items:center;margin:8px 0 12px;flex-wrap:wrap}.proj-sections button{font-size:14px;min-height:44px;margin:0}.proj-sections .chosen{background:var(--ios-primary);color:#fff}.project-search input{flex:1;padding:10px;border:1px solid #cbd5e1;border-radius:6px}


.map-box { background: #fff; border-radius: 12rpx; padding: 12rpx; margin-bottom: 16rpx; }
.native-map { width: 100%; height: 320rpx; border-radius: 8rpx; }
.map-tip { display: block; font-size: 22rpx; color: var(--ios-primary); margin-top: 8rpx; }
.share-tip { display: block; font-size: 22rpx; color: #16a34a; margin-top: 8rpx; }
.header-bar { margin-bottom: 18rpx; }
.opp-bar { background: #fff; border-radius: 12rpx; padding: 14rpx; margin-bottom: 16rpx; border: 1px solid #e2e8f0; }
.opp-picker { padding: 14rpx 16rpx; border: 1px solid #cbd5e1; border-radius: 8rpx; font-size: 15px; margin-bottom: 10rpx; }
.buyer-input { display: block; box-sizing: border-box; height: 44px; min-height: 44px; line-height: 44px; padding: 0 10px; border: 1px solid #cbd5e1; border-radius: 8rpx; font-size: 16px; }
.buyer-input :deep(.uni-input-wrapper), .buyer-input :deep(.uni-input-input) { height: 100%; }
.title { font-size: 34rpx; font-weight: 600; display: block; color: var(--ios-text-primary); }
.subtitle { font-size: 22rpx; color: #64748b; }
.proj-tabs { white-space: nowrap; margin-bottom: 16rpx; }
.proj-pill { display: inline-flex; align-items: center; gap: 8rpx; padding: 12rpx 20rpx; margin-right: 12rpx; border-radius: 999rpx; background: #fff; border: 1px solid #e2e8f0; }
.proj-pill.active { background: var(--ios-primary-dark); color: #fff; border-color: var(--ios-primary-dark); }
.mode-tag { font-size: 20rpx; opacity: 0.85; }
.ai-box { background: #fff; padding: 18rpx; border-radius: 12rpx; margin-bottom: 16rpx; }
.ai-summary { margin-top: 12rpx; }
.ai-title { font-size: 24rpx; color: var(--ios-primary-dark); display: block; margin-bottom: 8rpx; }
.ai-item { padding: 10rpx 0; border-top: 1px solid #f1f5f9; }
.unit-name { font-weight: 600; font-size: 26rpx; display: block; }
.reason { font-size: 22rpx; color: var(--ios-text-secondary); }
.unit-card { background: #fff; padding: 18rpx; border-radius: 12rpx; margin-bottom: 14rpx; }
.unit-top { display: flex; justify-content: space-between; font-weight: 600; margin-bottom: 6rpx; }
.unit-status { color: var(--ios-text-secondary); font-size: 24rpx; }
.unit-status.saleable { color: #166534; }
.unit-status.stale { color: #92400e; }
.unit-status.conflict { color: #b91c1c; }
.unit-meta { font-size: 24rpx; color: var(--ios-text-secondary); display: block; margin-bottom: 10rpx; }
.conflict-warn { font-size: 22rpx; color: #dc2626; display: block; margin-bottom: 8rpx; }
.verification-form { padding: 12px; background: #f5f7fa; }
.sync-issue { padding:10px; background:#fffbeb; color:#92400e; font-size:14px; }
.verification-form label { display: inline-flex; align-items: center; min-height: 44px; margin-right: 12px; }
.verification-form textarea { box-sizing: border-box; width: 100%; min-height: 76px; padding: 6px; background: white; }
.re-sheet-card { background: #fff; border: 1px solid #cbd5e1; border-radius: 12rpx; padding: 14px; margin-bottom: 14px; }
.re-comm-item { padding: 8px; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 6px; background: #f8fafc; }
.location-label {display:block;margin:8px 0;font-size:15px;color:var(--ios-text-primary)}
.location-label .buyer-input{margin-top:4px}
.location-actions{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.location-actions button{margin:0;min-height:44px;line-height:44px;color:var(--ios-primary-dark)}
.re-projects-page .project-primary{background:var(--ios-primary);color:white}
.re-projects-page .project-primary[disabled]{background:#e2e8f0;color:var(--ios-text-secondary)}
.buyer-input:focus-within{outline:2px solid var(--ios-primary);outline-offset:1px}
.location-message{display:block;margin:8px 0;line-height:1.5;font-size:14px;color:var(--ios-text-secondary)}
.community-choice{display:block;width:100%;min-height:48px;padding:2px 8px;text-align:left;line-height:1.55;background:transparent;color:var(--ios-text-primary)}
.community-choice .reason{display:block;font-size:14px}
.community-choice::after,.map-credit::after{border:0}
.map-credit{display:inline-block;margin:0;padding:5px 8px;min-height:44px;line-height:34px;background:transparent;color:var(--ios-primary-dark);font-size:13px;text-decoration:underline}
.project-pin-picker{margin:10px 0;padding:8px 0}

/* 高定房产项目卡片与房源卡片升级 */
.proj-hero-card{background:linear-gradient(180deg,#ffffff 0%,#f8fbff 100%);border:1px solid #e2e8f0;border-radius:16px;padding:15px;margin-bottom:12px;box-shadow:0 6px 18px rgba(15,23,42,.04)}
.proj-hero-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
.proj-hero-title-wrap{display:flex;align-items:center;gap:8px;min-width:0;flex:1;flex-wrap:wrap}
.proj-hero-name{font-size:19px;font-weight:750;color:#0f172a;letter-spacing:-.2px}
.proj-status-pill{padding:3px 9px;border-radius:999px;background:#ecfdf5;color:#047857;font-size:11px;font-weight:600}
.proj-edit-btn{margin:0;padding:0 11px;height:30px;border-radius:999px;background:#f1f5f9;color:#334155;font-size:12px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
.proj-edit-btn::after,.room-sale-toggle::after,.u-btn::after,.proj-filter-chip::after,.unit-verify-btn::after,.more-rooms-btn::after{border:none}
.proj-meta-box{background:#f8fafc;border:1px solid #eef2f7;border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:6px}
.proj-meta-row{display:flex;align-items:flex-start;gap:10px;font-size:12.5px;line-height:1.45}
.proj-meta-key{color:#64748b;width:54px;flex-shrink:0}
.proj-meta-val{color:#334155;flex:1;word-break:break-all}
.proj-meta-val.strong{color:#0f172a;font-weight:600}
.proj-filter-chip{margin:0;padding:0 12px;height:30px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:12px;font-weight:600;display:inline-flex;align-items:center;justify-content:center}

.room-toolbar{display:flex;align-items:center;gap:8px;margin-bottom:12px}
.room-search-input{flex:1;height:40px;min-height:40px;line-height:40px;padding:0 12px;border-radius:12px;background:#fff;border:1px solid #e2e8f0;font-size:13.5px;color:#0f172a;box-sizing:border-box}
.room-sale-toggle{margin:0;padding:0 12px;height:40px;border-radius:12px;background:#fff;border:1px solid #e2e8f0;color:#475569;font-size:12.5px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
.room-sale-toggle.active{background:#eff6ff;border-color:#bfdbfe;color:#1d4ed8}

.unit-card{background:#fff;border:1px solid #e7edf5;border-radius:16px;padding:15px;margin-bottom:12px;box-shadow:0 4px 14px rgba(15,23,42,.035)}
.unit-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
.unit-title-group{display:flex;align-items:center;gap:8px;min-width:0;flex:1}
.unit-code{font-size:16.5px;font-weight:750;color:#0f172a}
.unit-layout-pill{padding:2px 8px;border-radius:6px;background:#f1f5f9;color:#475569;font-size:11.5px;font-weight:600}
.unit-status-pill{padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:650;background:#f1f5f9;color:#475569;flex-shrink:0}
.unit-status-pill.saleable{background:#ecfdf5;color:#047857}
.unit-status-pill.stale{background:#fef3c7;color:#b45309}
.unit-status-pill.conflict{background:#fee2e2;color:#b91c1c}

.unit-price-row{display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:12px;background:linear-gradient(135deg,#f8fbff 0%,#f1f5f9 100%);margin-bottom:8px}
.unit-price-main{display:flex;align-items:baseline;gap:2px}
.unit-price-num{font-size:22px;font-weight:800;color:#dc2626;letter-spacing:-.5px;font-variant-numeric:tabular-nums}
.unit-price-unit{font-size:12.5px;font-weight:700;color:#dc2626}
.unit-specs-pills{display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.unit-spec-chip{font-size:12px;color:#334155;font-weight:500;background:#fff;padding:3px 8px;border-radius:6px;border:1px solid #e2e8f0}

.unit-extra-meta{display:flex;flex-wrap:wrap;gap:6px 12px;margin-bottom:6px}
.unit-sub-meta{font-size:12px;color:#64748b}
.unit-dossier-toggle{padding:4px 0 8px;display:inline-flex;align-items:center}
.unit-dossier-link{font-size:12.5px;color:#2563eb;font-weight:550}
.unit-dossier-box{background:#f8fafc;border-radius:10px;padding:10px 12px;margin-bottom:10px;display:flex;flex-direction:column;gap:5px}
.unit-dossier-row{display:flex;justify-content:space-between;gap:10px;font-size:12px}
.ud-key{color:#64748b}
.ud-val{color:#1e293b;font-weight:500;text-align:right}
.unit-verify-btn{margin:0 0 8px;height:32px;padding:0 12px;border-radius:8px;background:#fef3c7;color:#b45309;font-size:12px;font-weight:600;display:inline-flex;align-items:center;justify-content:center}

.unit-action-bar{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding-top:10px;border-top:1px solid #f1f5f9}
.u-btn{margin:0;height:36px;border-radius:10px;font-size:12.5px;font-weight:600;display:flex;align-items:center;justify-content:center;line-height:1}
.u-btn.outline{background:#f8fafc;border:1px solid #cbd5e1;color:#334155}
.u-btn.soft{background:#eff6ff;color:#1d4ed8}
.u-btn.primary{background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;box-shadow:0 3px 10px rgba(37,99,235,.22)}
.more-rooms-btn{width:100%;height:42px;border-radius:12px;background:#fff;border:1px solid #e2e8f0;color:#1d4ed8;font-size:13.5px;font-weight:600;display:flex;align-items:center;justify-content:center;margin:4px 0 20px}
.sheet-picker-bar{height:42px;padding:0 12px;border-radius:10px;background:#f8fafc;border:1px solid #cbd5e1;display:flex;align-items:center;justify-content:space-between;font-size:13.5px;color:#0f172a;font-weight:500;margin-top:8px}
.sheet-arrow{font-size:16px;color:#94a3b8}
.contact-draft-card{background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px;margin-top:10px;display:flex;flex-direction:column;gap:8px}
.contact-draft-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.contact-draft-foot{display:flex;align-items:center;justify-content:space-between}
.contact-switch{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:#475569}
.contact-del-btn{margin:0;padding:0 10px;height:28px;border-radius:8px;background:#fee2e2;color:#b91c1c;font-size:12px;font-weight:600;display:inline-flex;align-items:center;justify-content:center}
.sheet-add-btn{margin:10px 0 0;width:100%;height:38px;border-radius:10px;background:#eff6ff;color:#1d4ed8;font-size:13px;font-weight:600;display:flex;align-items:center;justify-content:center}
.sheet-footer-bar{display:grid;grid-template-columns:1fr 1.6fr;gap:10px;margin-top:16px;padding-top:12px;border-top:1px solid #f1f5f9}
.contact-del-btn::after,.sheet-add-btn::after{border:none}
</style>
