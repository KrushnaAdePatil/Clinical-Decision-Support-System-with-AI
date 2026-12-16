package com.pulmosight.cdss.repo;

import com.pulmosight.cdss.model.AssessmentEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AssessmentRepository extends JpaRepository<AssessmentEntity, Integer> {
    List<AssessmentEntity> findTop40ByOrderByCreatedAtDesc();
    long countByReviewStatus(String reviewStatus);
}
