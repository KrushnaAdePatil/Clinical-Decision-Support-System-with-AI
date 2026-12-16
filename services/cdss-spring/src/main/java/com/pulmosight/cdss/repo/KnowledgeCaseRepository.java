package com.pulmosight.cdss.repo;

import com.pulmosight.cdss.model.KnowledgeCaseEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface KnowledgeCaseRepository extends JpaRepository<KnowledgeCaseEntity, Integer> {
}
