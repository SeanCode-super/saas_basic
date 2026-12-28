package com.saasbasics.platform.modules.iam.mapper;

import com.saasbasics.platform.modules.iam.dto.WorkspaceDtos.Invitation;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** Global queries use only opaque account keys or the current verified local login.
 * All iam_* lookups run inside the specified local tenant, including on switch. */
@Mapper
public interface WorkspaceMapper {
    record Member(String memberId,String accountCode,long tenant,long user,String roleCode,boolean primaryLogin,
                  String status,long revision) {}
    record Area(String publicId,long tenant,String code,String name,String kind,String founder,String requestId,
                int seats,int gift,long revision,LocalDateTime expiresAt,String status,long tenantVersion,
                LocalDateTime trialEndsAt,boolean expired,LocalDateTime databaseNow) {}
    record Activation(String codeHash,String codeEnc,String kind,LocalDateTime expiresAt,
                      String usedRequest,Long tenant) {}
    record Offer(String inviteId,long tenant,String target,String status,LocalDateTime expiresAt,
                 String requestId,long actorId,String acceptedRequest) {}
    record Job(String name,String userType,String publicId,Long employeeId,Long deptId,Long positionId,
               String positionCode,long employeeVersion,long departmentVersion,long positionVersion,
               boolean mfa,LocalDateTime passwordAt) {}
    record Role(long id,String code,long version,String scope,LocalDateTime expiresAt) {}

    Member current(@Param("tenant") long tenant,@Param("user") long user);
    Member anchor(@Param("account") String account);
    Member lockAccount(@Param("account") String account);
    List<Member> memberships(@Param("account") String account);
    Member target(@Param("tenant") long tenant,@Param("account") String account);
    Member byId(@Param("tenant") long tenant,@Param("id") String id);
    List<Member> members(@Param("tenant") long tenant);
    int occupied(@Param("tenant") long tenant);
    Area area(@Param("tenant") long tenant);
    Area lockArea(@Param("tenant") long tenant);
    Area byRequest(@Param("request") String request);
    Area owned(@Param("account") String account,@Param("publicId") String publicId);
    List<Area> founded(@Param("account") String account,@Param("kind") String kind,@Param("request") String request);

    void addArea(@Param("id") String id,@Param("tenant") long tenant,@Param("kind") String kind,@Param("founder") String founder,@Param("request") String request,@Param("seats") int seats,@Param("gift") int gift);
    int upgradeAreaToTeam(@Param("tenant") long tenant);
    int promoteFounderMember(@Param("tenant") long tenant,@Param("account") String account,@Param("role") String role);
    void addMember(@Param("id") String id,@Param("account") String account,@Param("tenant") long tenant,@Param("user") long user,@Param("role") String role,@Param("primary") boolean primary);
    int rejoin(@Param("previous") String previous,@Param("next") String next,@Param("tenant") long tenant,@Param("user") long user);
    int revoke(@Param("tenant") long tenant,@Param("id") String id);
    String lockExisting(@Param("tenant") long tenant);
    Job job(@Param("tenant") long tenant,@Param("user") long user);
    List<Role> roles(@Param("tenant") long tenant,@Param("user") long user);
    int installed(@Param("tenant") long tenant);
    int installedForSession(@Param("tenant") long tenant);
    Long lockUser(@Param("tenant") long tenant,@Param("user") long user);
    String username(@Param("tenant") long tenant,@Param("user") long user);
    int retire(@Param("tenant") long tenant,@Param("user") long user);
    void retireEmployee(@Param("tenant") long tenant,@Param("employee") long employee);
    void signOut(@Param("tenant") long tenant,@Param("user") long user);
    String sessionVersion(@Param("session") long session,@Param("tenant") long tenant,@Param("user") long user);
    void bindSession(@Param("session") long session,@Param("tenant") long tenant,@Param("user") long user,@Param("version") String version,@Param("source") Long source);
    void event(@Param("tenant") long tenant,@Param("actor") long actor,@Param("type") String type,@Param("ref") String ref);

    Activation issued(@Param("issuer") long issuer,@Param("request") String request);
    Activation lockCode(@Param("hash") String hash);
    void issue(@Param("hash") String hash,@Param("encrypted") String encrypted,@Param("kind") String kind,@Param("issuer") long issuer,@Param("request") String request,@Param("expires") LocalDateTime expires);
    int consume(@Param("hash") String hash,@Param("request") String request,@Param("tenant") long tenant);

    Offer sent(@Param("tenant") long tenant,@Param("actor") long actor,@Param("request") String request);
    Offer received(@Param("id") String id,@Param("account") String account);
    Offer lockOffer(@Param("id") String id,@Param("tenant") long tenant);
    List<Invitation> incoming(@Param("account") String account);
    List<Invitation> outgoing(@Param("tenant") long tenant);
    Offer pending(@Param("tenant") long tenant,@Param("account") String account);
    void offer(@Param("id") String id,@Param("tenant") long tenant,@Param("actor") long actor,@Param("account") String account,@Param("request") String request,@Param("expires") LocalDateTime expires);
    int finish(@Param("id") String id,@Param("tenant") long tenant,@Param("status") String status,@Param("request") String request);
}
