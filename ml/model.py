"""
PulmoSight CDSS - Deep Learning Backbone Model Architecture
ResNet-18 fine-tuned for multi-class thoracic pathology classification
with Grad-CAM convolutional layer hooks.
"""

import torch
import torch.nn as nn
from torchvision.models import resnet18, ResNet18_Weights

THORACIC_CLASSES = [
    "Atelectasis",
    "Cardiomegaly",
    "Consolidation",
    "Edema",
    "Effusion",
    "Emphysema",
    "Fibrosis",
    "Infiltration",
    "Mass",
    "Nodule",
    "Pleural_Thickening",
    "Pneumonia",
    "Pneumothorax"
]

class ChestResNet(nn.Module):
    def __init__(self, num_classes=13, pretrained=True):
        super().__init__()
        weights = ResNet18_Weights.DEFAULT if pretrained else None
        self.backbone = resnet18(weights=weights)
        
        # Replace the final fully-connected layer with a clinical projection head
        in_features = self.backbone.fc.in_features
        self.backbone.fc = nn.Sequential(
            nn.Dropout(0.3),
            nn.Linear(in_features, 256),
            nn.ReLU(),
            nn.BatchNorm1d(256),
            nn.Dropout(0.2),
            nn.Linear(256, num_classes)
        )
        
        # Target layer for Grad-CAM
        self.target_layer = self.backbone.layer4[-1]

    def forward(self, x):
        return self.backbone(x)

    def get_target_layer(self):
        """Returns the final convolutional layer for Grad-CAM activation mapping."""
        return self.target_layer
