// Package metricgen turns the analytic options on a service's proto into its metric-read code — the library behind
// cmd/metric_generate (docs/technical/packages/san_analytic/context_decision.md).
//
// The options are declared in warehouse.analytic_base.v1 (proto/warehouse/analytic_base/v1/analytic.proto). This
// module never imports that package's Go code: the plugin binary does not know the extensions, so protogen keeps them
// as unknown fields, and model.go reads them back through dynamic extension types built from the descriptors buf hands
// the plugin.
package metricgen

import (
	"fmt"
	"strings"

	"google.golang.org/protobuf/compiler/protogen"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/descriptorpb"
	"google.golang.org/protobuf/types/dynamicpb"
)

// OptionsPackage is the proto package declaring the analytic options.
const OptionsPackage = "warehouse.analytic_base.v1"

const (
	metricExtension   = OptionsPackage + ".metric"
	sortExtension     = OptionsPackage + ".metric_sort"
	filterTypeEnum    = OptionsPackage + ".FilterType"
	groupTypeEnum     = OptionsPackage + ".GroupType"
	filterItemMessage = OptionsPackage + ".FilterItem"
	// MetricRefusal is what the generated checks refuse with — each metric service passes it on as its own
	// `<Service>Error`'s case carrying it (each-service-declares-its-refusals-as-one-error-oneof, ⚠ (2)).
	metricRefusalMessage = OptionsPackage + ".MetricRefusal"
)

// KeyKind is what a group's rows are keyed by — the san_metric runtime's Key.
type KeyKind string

const (
	KeyNone KeyKind = "KeyNone"
	KeyID   KeyKind = "KeyID"
	KeyDay  KeyKind = "KeyDay"
)

// File is one proto file holding at least one metric.
type File struct {
	Proto   *protogen.File
	Metrics []*Metric
	// Service is the file's MetricSearch / MetricData service — nil when the file declares none.
	Service *Service
}

// Metric is one `(metric)` message.
type Metric struct {
	Message  *protogen.Message
	ID       string
	Filters  []*Filter // supported, in the option's order
	Required []*Filter
	Groups   []*Group // supported, in the option's order
	Fields   []*Field // every single number field, in the proto's order
	// The MetricData oneof's cases that answer this metric — nil without a service, or without a group of that kind.
	ByID, ByDay, Summary *protogen.Field
}

// Sorts are the metric's `can_sort` fields.
func (m *Metric) Sorts() []*Field {
	var sorts []*Field

	for _, field := range m.Fields {
		if field.CanSort {
			sorts = append(sorts, field)
		}
	}

	return sorts
}

// Optionals are the metric's `optional` number fields — those a key may answer unset.
func (m *Metric) Optionals() []*Field {
	var optionals []*Field

	for _, field := range m.Fields {
		if field.Proto.Desc.HasPresence() {
			optionals = append(optionals, field)
		}
	}

	return optionals
}

func (m *Metric) hasKey(kind KeyKind) bool {
	for _, group := range m.Groups {
		if group.Key == kind {
			return true
		}
	}

	return false
}

// Field is a single number field of a metric.
type Field struct {
	Proto     *protogen.Field
	CanSort   bool
	MinSample int64
	// Sample is `rank_sample_field`; SampleField the metric's field it names, nil when it names a column of the query
	// that is no field (supplier's `units`).
	Sample      string
	SampleField *Field
}

// Name is the field's proto name — its column in the query.
func (f *Field) Name() string {
	return string(f.Proto.Desc.Name())
}

// Filter is a FilterType a metric supports.
type Filter struct {
	Value *protogen.EnumValue
	// Name is the value without its prefix, in Go case: FILTER_TYPE_DATE_RANGE is DateRange.
	Name string
	// Case is FilterItem's oneof case with the type's number (a-filter-names-one-id-and-shares-its-types-number).
	Case *protogen.Field
}

// IsDateRange reports whether the filter is the date range, which the generated code reads into two days.
func (f *Filter) IsDateRange() bool {
	return f.Value.Desc.Name() == "FILTER_TYPE_DATE_RANGE"
}

// Group is a GroupType a metric supports.
type Group struct {
	Value *protogen.EnumValue
	Name  string // GROUP_TYPE_SHOP is Shop
	Key   KeyKind
}

// Service is the service answering a file's metrics.
type Service struct {
	Proto          *protogen.Service
	SearchRequest  *protogen.Message
	SearchResponse *protogen.Message
	DataRequest    *protogen.Message
	DataResponse   *protogen.Message
	// Data is the MetricData message — one asked metric's answer, a oneof.
	Data *protogen.Message
	// RowsGroup is MetricDataRequest's `rows_group`, nil when the request has none.
	RowsGroup *protogen.Field
	// Refused is the service's `<Service>Error` oneof case carrying a MetricRefusal (its package's one error wrapper):
	// every refusal of the generated checks goes out as it.
	Refused *protogen.Field
}

// reader reads the analytic options off the descriptors buf hands the plugin.
type reader struct {
	types      *protoregistry.Types
	metric     protoreflect.ExtensionType
	sort       protoreflect.ExtensionType
	filterType *protogen.Enum
	groupType  *protogen.Enum
	filterItem *protogen.Message
	// files are every file the plugin was handed — a metric service's error wrapper is found among them.
	files []*protogen.File
}

// newReader finds the options package among the plugin's files. ok is false when none of them imports it — buf runs
// the plugin once per directory, and a directory with no metric never sees analytic.proto.
func newReader(plugin *protogen.Plugin) (*reader, bool, error) {
	r := &reader{types: new(protoregistry.Types), files: plugin.Files}

	for _, file := range plugin.Files {
		if file.Desc.Package() != OptionsPackage {
			continue
		}

		extensions := file.Desc.Extensions()

		for i := range extensions.Len() {
			extension := extensions.Get(i)
			extensionType := dynamicpb.NewExtensionType(extension)

			err := r.types.RegisterExtension(extensionType)
			if err != nil {
				return nil, false, fmt.Errorf("metric_generate: registering %s: %w", extension.FullName(), err)
			}

			switch extension.FullName() {
			case metricExtension:
				r.metric = extensionType
			case sortExtension:
				r.sort = extensionType
			}
		}

		for _, enum := range file.Enums {
			switch enum.Desc.FullName() {
			case filterTypeEnum:
				r.filterType = enum
			case groupTypeEnum:
				r.groupType = enum
			}
		}

		for _, message := range file.Messages {
			if message.Desc.FullName() == filterItemMessage {
				r.filterItem = message
			}
		}
	}

	if r.metric == nil {
		return nil, false, nil
	}

	if r.sort == nil || r.filterType == nil || r.groupType == nil || r.filterItem == nil {
		return nil, false, fmt.Errorf("metric_generate: %s lacks metric_sort, FilterType, GroupType or FilterItem", OptionsPackage)
	}

	return r, true, nil
}

// option reads an extension off a descriptor's options, re-reading their bytes with the dynamic types: nil when unset.
func (r *reader) option(options proto.Message, extension protoreflect.ExtensionType) (protoreflect.Message, error) {
	if options == nil || !options.ProtoReflect().IsValid() {
		return nil, nil
	}

	raw, err := proto.Marshal(options)
	if err != nil {
		return nil, err
	}

	resolved := options.ProtoReflect().New().Interface()

	err = proto.UnmarshalOptions{Resolver: r.types}.Unmarshal(raw, resolved)
	if err != nil {
		return nil, err
	}

	descriptor := extension.TypeDescriptor()
	if !resolved.ProtoReflect().Has(descriptor) {
		return nil, nil
	}

	return resolved.ProtoReflect().Get(descriptor).Message(), nil
}

func get(message protoreflect.Message, name string) (protoreflect.Value, bool) {
	field := message.Descriptor().Fields().ByName(protoreflect.Name(name))
	if field == nil {
		return protoreflect.Value{}, false
	}

	return message.Get(field), true
}

func enumNumbers(message protoreflect.Message, name string) []protoreflect.EnumNumber {
	value, ok := get(message, name)
	if !ok {
		return nil
	}

	list := value.List()
	numbers := make([]protoreflect.EnumNumber, 0, list.Len())

	for i := range list.Len() {
		numbers = append(numbers, list.Get(i).Enum())
	}

	return numbers
}

// readFile reads a file's metrics and its service. nil when the file holds no metric.
func (r *reader) readFile(file *protogen.File) (*File, error) {
	out := &File{Proto: file}

	for _, message := range allMessages(file.Messages) {
		metric, err := r.readMetric(message)
		if err != nil {
			return nil, err
		}

		if metric != nil {
			out.Metrics = append(out.Metrics, metric)
		}
	}

	if len(out.Metrics) == 0 {
		return nil, nil
	}

	for _, service := range file.Services {
		read, err := readService(service)
		if err != nil {
			return nil, err
		}

		if read == nil {
			continue
		}

		if out.Service != nil {
			return nil, fmt.Errorf("metric_generate: %s declares two metric services, %s and %s",
				file.Desc.Path(), out.Service.Proto.Desc.Name(), service.Desc.Name())
		}

		out.Service = read
	}

	if out.Service != nil {
		for _, metric := range out.Metrics {
			err := out.Service.answerCases(metric)
			if err != nil {
				return nil, err
			}
		}

		refused, err := r.refusedCase(file, out.Service)
		if err != nil {
			return nil, err
		}

		out.Service.Refused = refused
	}

	return out, nil
}

// refusedCase finds the one `<Service>Error` oneof case in the metric service's Go package that carries a
// MetricRefusal — the case its generated checks refuse as (each-service-declares-its-refusals-as-one-error-oneof, ⚠ (2):
// a service that passes san_metric's refusal on wraps it in its own <Service>Error). None, or two, is an error: a
// metric read never passes a refusal on untyped. buf hands the plugin every file of the directory (and what they
// import), so the package's error file is among r.files.
func (r *reader) refusedCase(file *protogen.File, service *Service) (*protogen.Field, error) {
	var found []*protogen.Field

	for _, other := range r.files {
		if other.GoImportPath != file.GoImportPath {
			continue
		}

		for _, message := range allMessages(other.Messages) {
			for _, oneof := range message.Oneofs {
				for _, field := range oneof.Fields {
					if field.Message != nil && field.Message.Desc.FullName() == metricRefusalMessage {
						found = append(found, field)
					}
				}
			}
		}
	}

	switch len(found) {
	case 1:
		return found[0], nil
	case 0:
		return nil, fmt.Errorf("metric_generate: %s serves metrics, but no oneof case in its package carries %s — add "+
			"`%s metric_refused = <n>;` to its <Service>Error (each-service-declares-its-refusals-as-one-error-oneof)",
			service.Proto.Desc.FullName(), metricRefusalMessage, metricRefusalMessage)
	default:
		return nil, fmt.Errorf("metric_generate: %s serves metrics, and %d oneof cases in its package carry %s (%s, %s …) — "+
			"keep one, in its <Service>Error", service.Proto.Desc.FullName(), len(found), metricRefusalMessage,
			found[0].Desc.FullName(), found[1].Desc.FullName())
	}
}

func allMessages(messages []*protogen.Message) []*protogen.Message {
	var all []*protogen.Message

	for _, message := range messages {
		all = append(all, message)
		all = append(all, allMessages(message.Messages)...)
	}

	return all
}

func (r *reader) readMetric(message *protogen.Message) (*Metric, error) {
	option, err := r.option(message.Desc.Options().(*descriptorpb.MessageOptions), r.metric)
	if err != nil {
		return nil, fmt.Errorf("metric_generate: reading %s's options: %w", message.Desc.FullName(), err)
	}

	if option == nil {
		return nil, nil
	}

	id, _ := get(option, "metric_id")
	metric := &Metric{Message: message, ID: id.String()}

	if metric.ID == "" {
		return nil, fmt.Errorf("metric_generate: %s declares (metric) with no metric_id", message.Desc.FullName())
	}

	for _, number := range enumNumbers(option, "supported_filters") {
		filter, err := r.filter(number)
		if err != nil {
			return nil, fmt.Errorf("metric_generate: %s: %w", message.Desc.FullName(), err)
		}

		metric.Filters = append(metric.Filters, filter)
	}

	for _, number := range enumNumbers(option, "required_filters") {
		filter, err := r.filter(number)
		if err != nil {
			return nil, fmt.Errorf("metric_generate: %s: %w", message.Desc.FullName(), err)
		}

		metric.Required = append(metric.Required, filter)
	}

	for _, number := range enumNumbers(option, "supported_group_by") {
		group, err := r.group(number)
		if err != nil {
			return nil, fmt.Errorf("metric_generate: %s: %w", message.Desc.FullName(), err)
		}

		metric.Groups = append(metric.Groups, group)
	}

	if !metric.hasKey(KeyNone) {
		return nil, fmt.Errorf("metric_generate: %s does not list GROUP_TYPE_SUMMARY — every metric has a headline",
			message.Desc.FullName())
	}

	err = r.readFields(metric)
	if err != nil {
		return nil, err
	}

	return metric, nil
}

func (r *reader) readFields(metric *Metric) error {
	byName := map[string]*Field{}

	for _, field := range metric.Message.Fields {
		if field.Desc.IsList() || field.Desc.IsMap() || !isNumber(field.Desc.Kind()) {
			continue
		}

		read := &Field{Proto: field}

		sort, err := r.option(field.Desc.Options().(*descriptorpb.FieldOptions), r.sort)
		if err != nil {
			return fmt.Errorf("metric_generate: reading %s's options: %w", field.Desc.FullName(), err)
		}

		if sort != nil {
			canSort, _ := get(sort, "can_sort")
			read.CanSort = canSort.Bool()

			minimum, _ := get(sort, "rank_min_sample")
			read.MinSample = minimum.Int()

			sample, ok := get(sort, "rank_sample_field")
			if ok {
				read.Sample = sample.String()
			}
		}

		if read.MinSample > 0 && read.Sample == "" {
			return fmt.Errorf("metric_generate: %s carries rank_min_sample but no rank_sample_field — the search cannot "+
				"tell what the minimum counts", field.Desc.FullName())
		}

		metric.Fields = append(metric.Fields, read)
		byName[read.Name()] = read
	}

	for _, field := range metric.Fields {
		if field.Sample != "" {
			field.SampleField = byName[field.Sample]
		}
	}

	return nil
}

func isNumber(kind protoreflect.Kind) bool {
	switch kind {
	case protoreflect.Int32Kind, protoreflect.Sint32Kind, protoreflect.Sfixed32Kind,
		protoreflect.Int64Kind, protoreflect.Sint64Kind, protoreflect.Sfixed64Kind,
		protoreflect.Uint32Kind, protoreflect.Fixed32Kind,
		protoreflect.Uint64Kind, protoreflect.Fixed64Kind,
		protoreflect.FloatKind, protoreflect.DoubleKind:
		return true
	default:
		return false
	}
}

func (r *reader) filter(number protoreflect.EnumNumber) (*Filter, error) {
	value := enumValue(r.filterType, number)
	if value == nil {
		return nil, fmt.Errorf("FilterType has no value %d", number)
	}

	filter := &Filter{Value: value, Name: camel(strings.TrimPrefix(string(value.Desc.Name()), "FILTER_TYPE_"))}

	for _, oneof := range r.filterItem.Oneofs {
		for _, field := range oneof.Fields {
			if protoreflect.EnumNumber(field.Desc.Number()) == number {
				filter.Case = field
			}
		}
	}

	if filter.Case == nil || filter.Case.Message == nil {
		return nil, fmt.Errorf("FilterItem has no message case numbered %d for %s", number, value.Desc.Name())
	}

	return filter, nil
}

func (r *reader) group(number protoreflect.EnumNumber) (*Group, error) {
	value := enumValue(r.groupType, number)
	if value == nil || number == 0 {
		return nil, fmt.Errorf("GroupType has no group %d", number)
	}

	name := strings.TrimPrefix(string(value.Desc.Name()), "GROUP_TYPE_")
	group := &Group{Value: value, Name: camel(name), Key: KeyID}

	switch name {
	case "SUMMARY":
		group.Key = KeyNone
	case "DAILY", "WEEKLY", "MONTHLY", "YEARLY":
		group.Key = KeyDay
	}

	return group, nil
}

func enumValue(enum *protogen.Enum, number protoreflect.EnumNumber) *protogen.EnumValue {
	for _, value := range enum.Values {
		if value.Desc.Number() == number {
			return value
		}
	}

	return nil
}

// camel is SHOP_RANGE as ShopRange.
func camel(upperSnake string) string {
	var b strings.Builder

	for _, part := range strings.Split(strings.ToLower(upperSnake), "_") {
		if part == "" {
			continue
		}

		b.WriteString(strings.ToUpper(part[:1]) + part[1:])
	}

	return b.String()
}

// readService is a service with both MetricSearch and MetricData — nil for any other.
func readService(service *protogen.Service) (*Service, error) {
	var search, data *protogen.Method

	for _, method := range service.Methods {
		switch method.Desc.Name() {
		case "MetricSearch":
			search = method
		case "MetricData":
			data = method
		}
	}

	if search == nil || data == nil {
		return nil, nil
	}

	out := &Service{
		Proto:          service,
		SearchRequest:  search.Input,
		SearchResponse: search.Output,
		DataRequest:    data.Input,
		DataResponse:   data.Output,
	}

	needs := []struct {
		message *protogen.Message
		fields  []string
	}{
		{search.Input, []string{"team_id", "group_by", "filters", "sort", "page"}},
		{search.Output, []string{"keys", "has_next"}},
		{data.Input, []string{"team_id", "group_by", "filters", "keys", "metric_ids"}},
		{data.Output, []string{"metric_datas", "as_of_unix"}},
	}

	for _, need := range needs {
		for _, name := range need.fields {
			if fieldNamed(need.message, name) == nil {
				return nil, fmt.Errorf("metric_generate: %s has no field %s — the generated %s reads it",
					need.message.Desc.FullName(), name, service.Desc.Name())
			}
		}
	}

	datas := fieldNamed(data.Output, "metric_datas")
	if datas.Message == nil || !datas.Desc.IsList() || len(datas.Message.Oneofs) != 1 {
		return nil, fmt.Errorf("metric_generate: %s.metric_datas is not a list of one-oneof messages",
			data.Output.Desc.FullName())
	}

	out.Data = datas.Message
	out.RowsGroup = fieldNamed(data.Input, "rows_group")

	return out, nil
}

func fieldNamed(message *protogen.Message, name string) *protogen.Field {
	for _, field := range message.Fields {
		if string(field.Desc.Name()) == name {
			return field
		}
	}

	return nil
}

// answerCases finds a metric's three answers in the MetricData oneof: the metric itself (the summary), and a message
// whose one map field holds it — keyed by uint64 (by id) or by string (by day).
func (s *Service) answerCases(metric *Metric) error {
	for _, field := range s.Data.Oneofs[0].Fields {
		if field.Message == nil {
			continue
		}

		if field.Message == metric.Message {
			metric.Summary = field

			continue
		}

		items := mapOf(field.Message, metric.Message)
		if items == nil {
			continue
		}

		switch items.Desc.MapKey().Kind() {
		case protoreflect.Uint64Kind:
			metric.ByID = field
		case protoreflect.StringKind:
			metric.ByDay = field
		}
	}

	missing := []string{}

	if metric.Summary == nil {
		missing = append(missing, "the summary (the metric itself)")
	}

	if metric.ByID == nil && metric.hasKey(KeyID) {
		missing = append(missing, "by id (map<uint64, metric>)")
	}

	if metric.ByDay == nil && metric.hasKey(KeyDay) {
		missing = append(missing, "by day (map<string, metric>)")
	}

	if len(missing) > 0 {
		return fmt.Errorf("metric_generate: %s has no case answering %s %s", s.Data.Desc.FullName(),
			metric.Message.Desc.Name(), strings.Join(missing, ", "))
	}

	return nil
}

// mapOf is a message's map field holding `value` — when it is the message's only field.
func mapOf(message *protogen.Message, value *protogen.Message) *protogen.Field {
	if len(message.Fields) != 1 {
		return nil
	}

	field := message.Fields[0]
	if !field.Desc.IsMap() || field.Message == nil || len(field.Message.Fields) != 2 {
		return nil
	}

	if field.Message.Fields[1].Message != value {
		return nil
	}

	return field
}
