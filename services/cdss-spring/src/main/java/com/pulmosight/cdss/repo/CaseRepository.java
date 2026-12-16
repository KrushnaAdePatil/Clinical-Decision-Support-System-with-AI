package com.pulmosight.cdss.repo;

import com.pulmosight.cdss.model.CaseEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CaseRepository extends JpaRepository<CaseEntity, Integer> {
    List<CaseEntity> findTop60ByOrderByCreatedAtDesc();
}
