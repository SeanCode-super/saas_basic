package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.modules.real_estate.dto.ReMapDtos.CommunityPlaceItem;
import java.util.List;

/** Licensed regional place index. Search only cities actually covered by this source. */
public interface RealEstatePlaceIndex {
    String source();
    boolean covers(String city);
    List<CommunityPlaceItem> search(String keyword, String city, int limit);
}
