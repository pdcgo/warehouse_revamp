package document_v1

import "github.com/pdcgo/warehouse_revamp/backend/services/document_service/docstore"

// SetStore swaps the service's object store and hands back the one it replaced — a test wraps the real store to make
// a delete fail (AppFileDelete's files-before-rows order).
func SetStore(s *Service, store docstore.ObjectStore) docstore.ObjectStore {
	old := s.store
	s.store = store

	return old
}

// RunEvery is the daily sweep's ticker, for the test of its timing without a database.
var RunEvery = runEvery

// The sweep's statements and the types it sweeps, for the concurrency audit's written-down schedules
// (generated_file_sweep_race_test.go): the schedule runs the sweep's own SQL, not a copy.
const (
	SweepLockSQL   = sweepLockSQL
	SweepPickSQL   = sweepPickSQL
	SweepDeleteSQL = sweepDeleteSQL
)

// The refusal helpers (refusals.go), for refusals_test.go's table: each one's code, English sentence and case.
var (
	RefuseNotFound               = notFound
	RefuseShareWithSelf          = shareWithSelf
	RefuseResourceTypeUnknown    = resourceTypeUnknown
	RefuseOrderLabelsNotUploaded = orderLabelsNotUploaded
	RefuseAppIconWrongType       = appIconWrongType
	RefuseFileTooLarge           = fileTooLarge
	RefuseUploadTokenMalformed   = uploadTokenMalformed
	RefuseUploadTokenInvalid     = uploadTokenInvalid
	RefuseUploadTokenExpired     = uploadTokenExpired
	RefuseNoPendingUpload        = noPendingUpload
	RefuseFileNotUploaded        = fileNotUploaded
	RefuseUploadedFileTooLarge   = uploadedFileTooLarge
	RefuseAppIconNotFound        = appIconNotFound
	RefuseNotAnAppIcon           = notAnAppIcon
)
