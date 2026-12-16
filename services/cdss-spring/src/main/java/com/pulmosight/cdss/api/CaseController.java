package com.pulmosight.cdss.api;

import com.pulmosight.cdss.model.CaseEntity;
import com.pulmosight.cdss.model.KnowledgeCaseEntity;
import com.pulmosight.cdss.repo.CaseRepository;
import com.pulmosight.cdss.repo.KnowledgeCaseRepository;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

/** Cases — session intake archive plus the validated prior-case knowledge base. */
@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "${cors.allowed-origins:*}")
public class CaseController {

    private final CaseRepository cases;
    private final KnowledgeCaseRepository knowledge;

    public CaseController(CaseRepository cases, KnowledgeCaseRepository knowledge) {
        this.cases = cases;
        this.knowledge = knowledge;
    }

    @GetMapping("/cases")
    public Map<String, Object> listCases() {
        return Map.of("ok", true, "cases", cases.findTop60ByOrderByCreatedAtDesc());
    }

    @GetMapping("/knowledge")
    public Map<String, Object> knowledgeBase() {
        List<KnowledgeCaseEntity> rows = knowledge.findAll();
        return Map.of("ok", true, "cases", rows);
    }
}
