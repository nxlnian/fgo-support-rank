"""Tests for scripts/build_site.py — single-file HTML builder."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import build_site  # noqa: E402


class TestBuildHtml(unittest.TestCase):
    def test_replaces_placeholders_and_keeps_css_js(self):
        tpl = (
            "<html><style>/*__CSS__*/</style><div id=\"app\"></div>"
            "<script>const DATA = /*__DATA__*/;/*__JS__*/</script></html>"
        )
        payload = {"servants": [{"name": "测试从者", "score": {"atk": 40}}]}
        html = build_site.build_html(tpl, "body{color:red}", "console.log(1);", payload)
        self.assertNotIn("/*__CSS__*/", html)
        self.assertNotIn("/*__DATA__*/", html)
        self.assertNotIn("/*__JS__*/", html)
        self.assertIn("body{color:red}", html)
        self.assertIn("console.log(1);", html)
        self.assertIn('"测试从者"', html)
        self.assertIn('"atk":40', html)

    def test_closing_script_tag_in_data_is_escaped(self):
        tpl = "<html><script>const DATA = /*__DATA__*/;/*__JS__*/</script></html>"
        payload = {"x": "a</script><script>alert(1)</script>"}
        html = build_site.build_html(tpl, "", "", payload)
        self.assertEqual(html.count("</script>"), 1)
        self.assertIn("a<\\/script><script>alert(1)<\\/script>", html)


class TestBuildFromFiles(unittest.TestCase):
    def test_build_from_files_has_real_content(self):
        html = build_site.build_from_files()
        self.assertNotIn("/*__DATA__*/", html)
        self.assertNotIn("/*__CSS__*/", html)
        self.assertNotIn("/*__JS__*/", html)
        self.assertIn("阿尔托莉雅·卡斯特", html)
        self.assertIn("奥伯龙", html)
        for token in ('id="dimTabs"', 'id="rankList"', 'id="drawer"', 'id="search"', "const DATA ="):
            self.assertIn(token, html)

    def test_output_path_is_project_root_html(self):
        self.assertEqual(build_site.OUT_PATH.name, "FGO辅助从者排行.html")
        self.assertEqual(build_site.OUT_PATH.parent, ROOT)

    def test_server_switch_and_update_ui_present(self):
        html = build_site.build_from_files()
        for token in (
            'id="serverSwitch"', 'data-server="cn"', 'data-server="jp"',
            'id="btnUpdate"', 'id="updateModal"', 'id="btnStartUpdate"',
            'id="btnCancelUpdate"', 'id="btnRestoreBuiltin"', 'id="updateBar"',
            'FgoScoring', 'FgoDataBuilder', '"servers":', '"jp":',
            'fgo-update:v4:',
        ):
            self.assertIn(token, html)
        self.assertNotIn("fgo-update:v3:", html)
        self.assertNotIn("fgo-update:v2:", html)
        self.assertNotIn("fgo-update:v1:", html)

    def test_scoring_rules_ui_matches_single_target_charge(self):
        html = build_site.build_from_files()
        for token in (
            "单个己方从者", "宝具值增加（即时充能）",
            "群体 30% + 单体 20% = 50", "宝具值获取提升", "回合充能",
            "宝具值获取", "特攻威力",
            "增伤口径", 'id="partChips"', "宝具威力", "暴击威力", "自选榜", "自选合计",
            'id="cardUpSelect"', 'id="specialDmgSelect"', "红卡魔放", "蓝卡魔放", "绿卡魔放",
            "特攻对象", "收起查询条件", 'id="btnToggleFilters"', 'id="filterBody"',
            "额外攻击（EX）", "不含特攻与额外攻击", "EX 增伤",
            "宝具辅助", 'id="npToggleChips"', "计入宝具", "不计入宝具", "默认不计入宝具", "所有榜单",
            "同源魔放 / 耐性不叠加", "特性限定效果", "只按单张指令卡", "仅限[神性]",
            'id="resDownSelect"', "降防", "降耐性", "色卡耐性", "自选合计", "维度下限联动", "防御力下降",
        ):
            self.assertIn(token, html)
        for old in ('id="cardColorChips"', 'id="specialTargetChips"',
                    'id="cardColorRow"', 'id="specialTargetRow"'):
            self.assertNotIn(old, html, "魔放 / 特攻威力改为原生下拉后不应再有展开子行: " + old)
        self.assertNotIn('id="resColorRow"', html)
        self.assertNotIn('id="resColorChips"', html)
        self.assertNotIn('id="chkSpecial"', html)
        self.assertNotIn("增伤不计特攻", html)
        for token in ("有充能", "有回合充能", "有特攻威力", "有无敌"):
            self.assertNotIn(token, html)

    def test_account_owned_ui_present(self):
        html = build_site.build_from_files()
        for token in (
            'id="btnAccount"', 'id="ownedBadge"',
            'id="ownedFilterChips"', 'data-owned-filter="all"', 'data-owned-filter="owned"',
            'data-owned-filter="unowned"', 'id="ownedYesCount"',
            'id="accountModal"', 'id="accountInfo"', 'id="btnPickAccountFile"',
            'id="accountFile"', 'id="accountDrop"', 'id="accountText"',
            'id="btnParseAccount"', 'id="btnClearAccountText"', 'id="accountPreview"',
            'id="accountStatus"', 'id="btnClearOwned"', 'id="accountClose"',
            'id="btnManualOwned"', 'id="ownedPickerModal"', 'id="ownedPickerSearch"',
            'id="ownedPickerFilter"', 'id="ownedPickerList"', 'id="ownedPickerInfo"',
            'id="btnOwnedPickVisible"', 'id="btnOwnedUnpickVisible"',
            'id="ownedPickerDone"', 'id="ownedPickerClose"', 'data-owned-pick',
            'parseAccountText', 'matchServantIds', 'filterOwnedPicker', 'fgo-owned:v1:',
            'data-own-toggle', 'ownedFilter',
        ):
            self.assertIn(token, html)
        self.assertNotIn('class="own-check"', html, "主界面不应再有持有复选框")
        self.assertNotIn(".own-check", html, "已移除的主界面复选框样式不应残留")

    def test_dashboard_layout_and_controls_present(self):
        html = build_site.build_from_files()
        for token in (
            'class="layout"', 'id="filterPanel"', 'class="main-col"',
            'id="presetBtn"', 'id="presetPanel"', 'id="presetList"',
            'id="presetNameInput"', 'id="btnSavePreset"', 'id="presetStatus"',
            'id="hideZeroToggle"', 'id="hiddenZeroNote"',
            'id="hideMaxBondToggle"', "隐藏满羁绊",
            '属性与阵营', 'id="foldAttrs"',
            "own-star-btn", "data-own-star", "dims-strip", "score-bar", "sv-sub-mobile",
            "content-visibility: auto", "contain-intrinsic-size",
            "bond-pill", "含羁绊数据", "drawerBondLine", "detail-bond",
            "isMaxBondHidden", "hiddenMaxBond", "friendshipExceedCount",
        ):
            self.assertIn(token, html)
        self.assertIn('class="search-row"', html)

    def test_dashboard_behavior_wiring_present(self):
        html = build_site.build_from_files()
        for token in (
            'closest(".own-star-btn")', 'e.target.closest(".own-star-btn")',
            "fgo-filter-presets:v1", "fgo-ui:v1",
            "applyFilterConfig(", "renderPresetList(", "saveCurrentPreset(",
            "syncBodyLock(", "visibleRowsFor(matched", "ROW_CACHE",
            'const keep = {', "hideZeroToggle", "hideMaxBondToggle",
            "hideMaxBond: !!state.hideMaxBond",
        ):
            self.assertIn(token, html)

    def test_top_filter_layout_and_precondition_mode(self):
        html = build_site.build_from_files()
        self.assertLess(html.index('id="filterPanel"'), html.index('class="main-col"'),
                        "筛选面板应位于顶部榜单主列之前，而不是左侧栏")
        for token in (
            'id="btnMoreFilters"', 'id="filterMore"', 'id="tagModeHint"',
            '拥有其一', '同时拥有', 'quick-main-grid', 'more-grid',
        ):
            self.assertTrue(token in html, "missing token: " + token)
        t_start = html.index('id="foldTraits"')
        t_end = html.index('id="foldEffects"', t_start)
        self.assertNotIn('id="traitMode"', html[t_start:t_end],
                         "同时拥有/拥有其一开关不应再藏在特性折叠块内部")
        self.assertLess(html.index('id="traitMode"'), t_start)
        self.assertNotIn('grid-template-columns: 238px', html, "不应再保留左侧 238px 侧栏列宽")

    def test_part_select_options_readable_under_dark_color_scheme(self):
        html = build_site.build_from_files()
        css = html.split("<style>", 1)[1].split("</style>", 1)[0]
        # 系统深色模式下原生下拉弹层会被渲染成深底：下拉必须锁定浅色方案，
        # 并要求 option 同时固定深色文字 + 浅色背景，避免选中后（.active）出现深底深字。
        self.assertRegex(css, r"\.chip-select\s*\{[^}]*color-scheme:\s*light",
                         "下拉需声明 color-scheme: light，避免弹层跟随系统深色变深底")
        self.assertRegex(css, r"\.chip-select\s+option\s*\{[^}]*color:\s*#1f2937",
                         "下拉选项需固定深色文字")
        self.assertRegex(css, r"\.chip-select\s+option\s*\{[^}]*background:\s*#fff",
                         "下拉选项需固定浅色背景")

    def test_topbar_meta_line_has_full_title_tooltip(self):
        html = build_site.build_from_files()
        # 顶栏副标题超长会被省略号截断：必须把完整文本同步到 title，悬停时可看清全部信息
        for token in ("metaEl.title = fullText", "metaEl.textContent = fullText"):
            self.assertIn(token, html)

    def test_facet_counts_follow_current_filters(self):
        html = build_site.build_from_files()
        for token in ("function facetCounts(", "function updateFacetCounts(", "updateFacetCounts(owned);"):
            self.assertIn(token, html)

    def test_sticky_header_offsets_follow_measured_heights(self):
        html = build_site.build_from_files()
        for token in (
            "--topbar-h: 59px", "--sticky-head-top: 108px",
            "top: var(--topbar-h)", "top: var(--sticky-head-top)",
            "function stickyHeaderTops(", "function syncStickyHeaderOffsets(",
            "ResizeObserver",
        ):
            self.assertIn(token, html)
        self.assertNotIn("top: 114px", html,
                         "表头吸顶偏移不应再写死为 114px（标签栏下沿实际在 107px，会露出 7px 空隙）")
        self.assertNotIn("top: 58px", html,
                         "维度标签栏吸顶偏移不应再写死为 58px（顶栏连边框实际 59px）")


if __name__ == "__main__":
    unittest.main()