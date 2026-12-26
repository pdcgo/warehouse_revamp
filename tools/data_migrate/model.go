package main

type User struct {
	ID          uint `gorm:"primarykey"`
	Name        string
	Username    string
	Password    string
	Email       string
	PhoneNumber string
}
