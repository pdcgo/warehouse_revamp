package data_migrate

import "fmt"

type Stack[T any] struct {
	Items []T
}

func NewStack[T any]() *Stack[T] {
	return &Stack[T]{
		Items: make([]T, 0),
	}
}

// Push adds an item to the top of the stack
func (s *Stack[T]) Push(item T) {
	s.Items = append(s.Items, item)
}

// Pop removes and returns the top item
func (s *Stack[T]) Pop() (T, bool) {
	if len(s.Items) == 0 {
		var zero T
		return zero, false
	}
	index := len(s.Items) - 1
	item := s.Items[index]

	// Zero out the element to prevent memory leaks with pointers/strings
	var zero T
	s.Items[index] = zero

	s.Items = s.Items[:index]
	return item, true
}

// Peek returns the top item without removing it
func (s *Stack[T]) Peek() (T, bool) {
	if len(s.Items) == 0 {
		var zero T
		return zero, false
	}
	return s.Items[len(s.Items)-1], true
}

func main() {
	var s Stack[string]
	s.Push("first")
	s.Push("second")

	val, ok := s.Pop() // "second", true
	fmt.Println(val, ok)
}
