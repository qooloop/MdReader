package main

import (
	"archive/zip"
	"errors"
	"log"
	"os"
)

func main() {
	if len(os.Args) != 3 {
		log.Fatal("usage: pack-assets <directory> <output.zip>")
	}
	output, err := os.Create(os.Args[2])
	if err != nil {
		log.Fatal(err)
	}
	archive := zip.NewWriter(output)
	if err := errors.Join(archive.AddFS(os.DirFS(os.Args[1])), archive.Close(), output.Close()); err != nil {
		log.Fatal(err)
	}
}
