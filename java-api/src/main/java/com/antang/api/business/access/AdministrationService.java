package com.antang.api.business.access;

import com.antang.api.business.BusinessError;
import com.antang.api.business.access.AdministrationRepository.Application;
import com.antang.api.business.access.AdministrationRepository.Overview;
import com.antang.api.business.access.AdministrationRepository.Person;
import com.antang.api.business.access.GrantService.Patients;
import com.antang.api.business.account.AccountPasswords;
import com.antang.api.business.account.AccountRepository;
import com.antang.api.business.account.AccountRepository.UserView;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class AdministrationService {
    private final AdministrationRepository admin;
    private final AccountRepository accounts;
    private final GrantRepository grants;
    private final AccountPasswords passwords;

    public AdministrationService(AdministrationRepository admin, AccountRepository accounts,
                                 GrantRepository grants, AccountPasswords passwords) {
        this.admin = admin;
        this.accounts = accounts;
        this.grants = grants;
        this.passwords = passwords;
    }

    public OwnApplication own(UUID actor) {
        if (accounts.userView(actor) == null) {
            throw BusinessError.unauthorized();
        }
        return new OwnApplication(admin.latest(actor));
    }

    @Transactional
    public Application submit(UUID actor, ApplicationRequest request) {
        if (!activePatient(admin.lockPerson(actor))) {
            throw new BusinessError(HttpStatus.FORBIDDEN, "当前账号不能提交医护申请");
        }
        UUID id = admin.submit(actor, request.fullName(), request.organization());
        if (id == null) {
            throw new BusinessError(HttpStatus.CONFLICT, "已有待审批申请，请勿重复提交");
        }
        admin.updateName(actor, request.fullName());
        grants.audit(actor, null, actor, null, "clinician_application:submit");
        return admin.application(id);
    }

    public Overview overview(UUID actor) {
        requireResearcher(actor);
        return admin.overview();
    }

    public Applications applications(UUID actor, String status, UUID after, int limit) {
        requireResearcher(actor);
        List<Application> rows = admin.applications(status, after, limit + 1);
        return rows.size() > limit ? new Applications(rows.subList(0, limit), rows.get(limit - 1).id())
                : new Applications(rows, null);
    }

    @Transactional
    public Application review(UUID actor, UUID id, Review request) {
        requireResearcher(actor);
        Application current = admin.application(id);
        if (current == null) {
            throw new BusinessError(HttpStatus.NOT_FOUND, "申请不存在");
        }
        UUID target = current.applicant().id();
        Person applicant = admin.lockPerson(target);
        if (!"pending".equals(admin.lockApplication(id))) {
            throw new BusinessError(HttpStatus.CONFLICT, "申请已处理，请刷新列表");
        }
        if (!activePatient(applicant)) {
            throw new BusinessError(HttpStatus.CONFLICT, "申请人当前身份或账号状态已变化，请核对账号");
        }
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        if ("approve".equals(request.decision())) {
            admin.promote(target, actor, now);
            admin.review(id, actor, "approved", null, now);
        } else {
            admin.review(id, actor, "rejected", request.reason(), now);
        }
        grants.audit(actor, null, target, null, "clinician_application:" + request.decision());
        return admin.application(id);
    }

    public Patients clinicians(UUID actor, UUID after, int limit) {
        requireResearcher(actor);
        List<UserView> rows = admin.clinicians(after, limit + 1);
        return rows.size() > limit ? new Patients(rows.subList(0, limit), rows.get(limit - 1).id())
                : new Patients(rows, null);
    }

    @Transactional
    public UserView createClinician(UUID actor, NewClinician request) {
        requireResearcher(actor);
        UUID id = UUID.randomUUID();
        try {
            accounts.insertUser(id, request.username(), request.normalized(), request.fullName(),
                    passwords.encode(request.password()), "clinician");
            grants.audit(actor, null, id, null, "clinician:create");
        } catch (DataIntegrityViolationException error) {
            throw new BusinessError(HttpStatus.CONFLICT, "用户名已存在，请使用添加已有账号或更换用户名");
        }
        return grants.userView(id);
    }

    @Transactional
    public UserView assign(UUID actor, String normalized) {
        requireResearcher(actor);
        Person target = admin.lockByName(normalized);
        if (target == null) {
            throw new BusinessError(HttpStatus.NOT_FOUND, "账号不存在，请先注册或创建医护账号");
        }
        if (!activePatient(target)) {
            throw new BusinessError(HttpStatus.CONFLICT, "只能将启用中的患者账号添加为医护");
        }
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        admin.promote(target.id(), actor, now);
        admin.approvePending(target.id(), actor, now);
        return grants.userView(target.id());
    }

    private void requireResearcher(UUID actor) {
        UserView user = accounts.userView(actor);
        if (user == null || !"researcher".equals(user.role())) {
            throw new BusinessError(HttpStatus.FORBIDDEN, "当前账号没有此操作权限");
        }
    }

    private static boolean activePatient(Person person) {
        return person != null && person.active() && "patient".equals(person.role());
    }

    public record ApplicationRequest(String fullName, String organization) {}
    public record Review(String decision, String reason) {}
    public record NewClinician(String username, String normalized, String password, String fullName) {}
    public record OwnApplication(Application application) {}
    public record Applications(List<Application> applications, UUID nextAfter) {}
}
