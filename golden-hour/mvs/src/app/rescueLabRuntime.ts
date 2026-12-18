/** 救援实验的按需加载边界；建筑主包只保留类型与极薄调用。 */
export { evaluateRescueLab, rescueLabGuidance } from './rescueLab';
export {
  createRescueLabFeedbackState,
  diffRescueLabFeedback,
  rescueLabCurrentWarning,
  rescueLabResidentStatus,
} from './rescueLabFeedback';
export {
  LAB_SECTORS,
  labCoverageText,
  labSectorCoverage,
  labSectorFacing,
  nearestLabSector,
} from './rescueLabSectors';
export {
  labDoorBackdraft,
  labDoorFlash,
  labDoorReview,
  labDoorState,
  labDoorText,
  syncLabDoorHeat,
} from './rescueLabDoor';
export {
  LAB_CORRIDOR_SMOKE_CAP,
  labCorridorSmoke,
  labFlowReview,
  labFlowText,
  labMovementFactor,
  labSmokeLevel,
  stepLabSmoke,
} from './rescueLabFlow';
export {
  createLabRadioState,
  labRadioReview,
  stepLabRadio,
} from './rescueLabRadio';
export {
  LAB_VARIANTS,
  applyLabVariant,
  applyLabVariantForSeed,
  labVariantById,
  labVariantFor,
  labVariantProgress,
  labVariantReview,
  recordLabVariantDone,
} from './rescueLabVariant';
export {
  LAB_CREW_SMOKE_LIMIT,
  cancelLabCrew,
  createLabCrewState,
  labCrewBusy,
  labCrewAtDoor,
  labCrewCloseReport,
  labCrewCommandMessage,
  labCrewHoldLabel,
  labCrewHoldReview,
  labCrewOrderReview,
  labCrewOrderReason,
  labCrewSearchOutcome,
  labCrewSearchReport,
  labCrewText,
  labHoldDebug,
  labOrdersDebug,
  orderLabCrewClose,
  orderLabCrewRelay,
  orderLabCrewSearch,
  setLabCrewHold,
  stepLabCrew,
  stepLabCrewHold,
} from './rescueLabCrew';
export {
  checkpointsAfterRescueLabRestore,
  createRescueLabCheckpoint,
  createRescueLabPanel,
  emptyRescueLabCheckpoints,
} from './rescueLabPanel';
export type { RescueLabEvidence } from './rescueLab';
export type {
  RescueLabFeedbackState,
  RescueLabFeedbackResident,
} from './rescueLabFeedback';
export type {
  RescueLabCheckpoint,
  RescueLabCheckpointKind,
  RescueLabCheckpoints,
  RescueLabMapMark,
  RescueLabPanelApi,
} from './rescueLabPanel';
export type { LabSector, LabSectorCoverage } from './rescueLabSectors';
export type { LabDoorLevel, LabDoorState } from './rescueLabDoor';
export type { LabSmokeLevel } from './rescueLabFlow';
export type { LabRadioMessage, LabRadioState, LabRadioTone } from './rescueLabRadio';
export type { LabCrewPhase, LabCrewState } from './rescueLabCrew';
