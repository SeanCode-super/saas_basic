package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReIntakeDtos.*;
import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;

/** A suggestion only. Unlabelled money, unknown fees and status must never become saleable facts. */
final class RealEstateIntakeParser {
    private RealEstateIntakeParser() {}
    record Parsed(Form form, List<String> notices) {}
    private static final String AMOUNT="([0-9]{1,12}(?:\\.[0-9]{1,6})?)\\s*(万(?:元)?|元)?(?![0-9.,千亿])";
    private static final String PREFIX="\\s*[:=]?\\s*";
    private static final Pattern ID=Pattern.compile("(?<![\\w-])([a-zA-Z0-9]{1,12})[-－]([a-zA-Z0-9]{1,6})[-－]([a-zA-Z0-9]{1,12})(?![\\w-])");
    private static final Pattern PERSONAL=Pattern.compile("1[3-9]\\d{9}|[0-9]{17}[0-9xX]|@|https?://");
    private static final Set<String> COST_HEADERS=Set.of("房款","裸房价","房价","房款(元)","房款(万)","房款(万元)","总价","总价(元)","总价(万)","总价(万元)");
    private static final Set<String> FEE_HEADERS=Set.of("必付费用","必付费用(元)","必付费用(万元)","必付费用(万)","必付费","附加费","必付");
    private static final Set<String> BUILDING_HEADERS=Set.of("楼栋","楼栋号","楼号","栋号");
    private static final Set<String> ROOM_HEADERS=Set.of("房号","室号","房间号");

    static Parsed parse(String input) {
        if (input==null || input.isBlank() || input.length()>24000)
            throw new BizException("INTAKE_BAD_TEXT","请按一张价目表分批导入，每次不超过 24000 字");
        String text=Normalizer.normalize(input,Normalizer.Form.NFKC);
        String name=field(text,"(?:项目名称|楼盘名称|项目|楼盘|案名)",120);
        String city=field(text,"(?:城市|所在城市)",50);
        String code=field(text,"(?:项目编码|楼盘编号|项目代码|楼盘编码)",64);
        if (!code.matches("[A-Za-z0-9_-]{1,64}")) code="";
        var rooms=new ArrayList<Room>();
        var notes=new LinkedHashSet<String>();
        List<String> headers=null;
        boolean framed=false;
        int unrecognized=0;
        for (String raw:text.split("\\R")) {
            var line=raw.strip();
            if (line.isEmpty()) continue;
            // Strip only the outer Markdown table frame, never a missing fee/status cell.
            if (raw.contains("\t")) line=raw;
            else if (line.startsWith("|") && line.endsWith("|") && line.length()>1 &&
                    (framed || headers==null)) {
                framed=true;
                line=line.substring(1,line.length()-1);
            }
            if (line.length()>1000) { unrecognized++;continue; }
            List<String> cells=cells(line);
            if (cells.stream().anyMatch(BUILDING_HEADERS::contains) && cells.stream().anyMatch(ROOM_HEADERS::contains)) {
                headers=cells;
                continue;
            }
            Room row;
            if (headers!=null && !line.matches("[-: |]+")) {
                if (cells.size()!=headers.size()) { unrecognized++;continue; }
                row=tabular(headers,cells,notes);
            } else row=sentence(line,notes);
            if (row==null) {
                if (line.matches(".*[0-9].*") && !line.matches("^(?:项目|楼盘|城市|案名).*")) unrecognized++;
                continue;
            }
            if (rooms.size()==40) throw new BizException("INTAKE_LIMIT","一份草稿最多 40 套，请分批导入");
            rooms.add(row);
        }
        if (unrecognized>0) notes.add(unrecognized+" 行未能安全拆分，请对照原件补录。");
        if (rooms.isEmpty()) notes.add("未识别出完整房号，请补录楼栋和房号。");
        if (rooms.stream().anyMatch(r->r.fee().isEmpty())) notes.add("未列出的必付费用留空，确实没有才填 0。");
        if (rooms.isEmpty() && city.isEmpty() && name.isEmpty() && code.isEmpty())
            throw new BizException("INTAKE_UNREADABLE","未识别出对应项目或房号，请粘贴含楼栋与房号的价目表");
        return new Parsed(new Form(code,name,city,"",List.copyOf(rooms)),List.copyOf(notes));
    }

    private static List<String> cells(String line) {
        String delimiter=line.contains("\t")?"\\t":line.contains("|")?"\\|":line.contains(",")?",":"\\s+";
        return Arrays.stream(line.split(delimiter,-1)).map(x->x.trim().replace("\"","")).toList();
    }

    private static String field(String text,String label,int limit) {
        String value=first(text,"(?:^|[\\s,;|])"+label+"[ \\t]*[:=][ \\t]*([^\\s,;|]{1,"+limit+"})(?=$|[\\s,;|])");
        return PERSONAL.matcher(value).find()?"":value;
    }

    private static String first(String text,String expr) {
        var m=Pattern.compile(expr).matcher(text);
        return m.find()?m.group(1):"";
    }

    private static Room sentence(String line,Set<String> notes) {
        line=line.replaceAll("(?<!\\d)(?:19|20)\\d{2}-[01]?\\d-[0-3]?\\d(?!\\d)"," ");
        var addr=ID.matcher(line);
        String building=first(line,"([A-Za-z0-9]{1,10})\\s*(?:号楼|栋|幢|#)");
        if (building.isEmpty()) building=first(line,"(?:楼栋|楼号)"+PREFIX+"([A-Za-z0-9]{1,10})");
        String entrance=first(line,"([A-Za-z0-9]{1,6})单元");
        String room=first(line,"(?:房号"+PREFIX+"|单元\\s*|号楼\\s*|栋\\s*|#\\s*)([A-Za-z0-9]{3,10})(?![\\d.万㎡平方米])");
        if (room.isBlank()) room=first(line,"([A-Za-z0-9]{2,10})(?:室|房)(?!厅|款)");
        if (addr.find()) {
            building=addr.group(1);entrance=addr.group(2);room=addr.group(3);
            if (addr.find()) return null;
        }
        if (building.isEmpty() || room.isEmpty()) return null;
        String floor=first(line,"(-?[0-9]{1,3})(?:楼层|层)");
        String area=first(line,"([0-9]{1,5}(?:\\.[0-9]{1,2})?)\\s*(?:m2|平方米|平米|平)");
        String layout=first(line,"([一二三四五六七八九十0-9]{1,2}[居室房](?:[一二三四五六七八九十0-9]{1,2}[厅卫]){0,2})(?!号|款)");
        String price=amount(line,"(?:房款|裸房价|房价|报价|总价|售价)",notes);
        if (line.matches(".*(?:含费|含必付|全包|含税|一口价|已含|含车位|另计|起价).*")) {
            price="";
            notes.add("发现含费或价格范围不明的报价，请拆分房款和必付费用，避免重复计入。");
        }
        String fee=amount(line,"(?:必付费用|必付费|必付|附加费)",notes);
        if (line.contains("总价") && !fee.equals("0")) {
            notes.add("总价是否含费不明，请按原件单独填写不含另付费用的房款。");
            price="";
        }
        String status=line.matches(".*(?:停售|下架|已售|锁定|不可售|非可售|未售|预留|售罄).*")?"OFF_SHELF":
                line.contains("可售")?"AVAILABLE":"";
        return clean(building,entrance,floor,room,layout,area,price,fee,status);
    }

    private static String amount(String line,String label,Set<String> notes) {
        var m=Pattern.compile(label+PREFIX+AMOUNT).matcher(line);
        if (!m.find()) return "";
        String unit=m.group(2);
        if (unit==null||m.find()) {
            notes.add("金额缺单位或出现多个报价，请查验原件后填写。");
            return "";
        }
        m.reset();
        if (!m.find()) return "";
        return money(m.group(1),unit);
    }

    private static String money(String value,String unit) {
        if (unit==null||unit.isEmpty()||!value.matches("[0-9]{1,12}(?:\\.[0-9]{1,6})?")) return "";
        BigDecimal v=new BigDecimal(value).movePointRight(unit.startsWith("万")?4:0).stripTrailingZeros();
        if (v.scale()>2||v.compareTo(new BigDecimal("1000000000000"))>=0) return "";
        return v.toPlainString();
    }

    private static String cellMoney(String header,String cell) {
        var m=Pattern.compile(AMOUNT).matcher(cell);
        if (!m.matches()) return "";
        String unit=m.group(2);
        if (unit==null) unit=header.contains("万")?"万":header.contains("元")?"元":null;
        return money(m.group(1),unit);
    }

    private static Room tabular(List<String> headers,List<String> values,Set<String> notes) {
        String building="",entrance="",floor="",room="",layout="",area="",price="",fee="",status="";
        boolean total=false;
        int priceCount=0,feeCount=0;
        for (int i=0;i<headers.size();i++) {
            String h=headers.get(i),v=values.get(i);
            if (BUILDING_HEADERS.contains(h)) building=v.replaceFirst("(?:号楼|栋|#)$","");
            else if (ROOM_HEADERS.contains(h)) room=v.replaceFirst("室$","");
            else if (COST_HEADERS.contains(h)) {
                price=cellMoney(h,v);
                total=h.startsWith("总价");
                priceCount++;
            } else if (FEE_HEADERS.contains(h)) { fee=cellMoney(h,v);feeCount++; }
            else if (h.startsWith("单元")) entrance=v.replace("单元","");
            else if (h.equals("楼层")||h.equals("层")) floor=v.replace("层","");
            else if (h.equals("户型")) layout=v;
            else if (h.contains("面积")&&!h.contains("套内")) area=v.replaceFirst("(?:m2|平方米|平米|平)$","");
            else if (h.equals("房态")||h.equals("状态")) status=switch (v) {
                case "可售","在售" -> "AVAILABLE";
                case "停售","下架","已售","锁定","售罄" -> "OFF_SHELF";
                default -> "";
            };
        }
        if (building.isEmpty() || room.isEmpty()) return null;
        if (priceCount>1 || feeCount>1 || (total && !fee.equals("0"))) {
            price="";
            if (feeCount>1) fee="";
            notes.add("存在重复金额列或总价是否含费不明，请核实房款和另付费用。");
        }
        return clean(building,entrance,floor,room,layout,area,price,fee,status);
    }

    private static Room clean(String b,String e,String f,String r,String layout,String area,String price,String fee,String status) {
        return new Room(part(b),part(e),f.matches("-?[0-9]{1,3}")?f:"",part(r),
                layout.matches("[\\p{IsHan}A-Za-z0-9-]{1,24}")&&!PERSONAL.matcher(layout).find()?layout:"",
                area.matches("\\d{1,5}(?:\\.\\d{1,2})?")?area:"",price,fee,"",status,false,false);
    }
    private static String part(String s) {
        return s.matches("[\\p{IsHan}A-Za-z0-9-]{1,20}")&&!PERSONAL.matcher(s).find()?s:"";
    }
}
