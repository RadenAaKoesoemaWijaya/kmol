import argparse
import csv
import io
import zipfile
from itertools import islice
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description="Create the 64-row Tox21 CPU smoke-test dataset.")
    parser.add_argument("archive", type=Path, help="Path to data/datasets.zip")
    parser.add_argument("output", type=Path, help="Path for tox21_mini.csv")
    args = parser.parse_args()

    with zipfile.ZipFile(args.archive) as archive:
        with archive.open("datasets/tox21.csv") as compressed_csv:
            with io.TextIOWrapper(compressed_csv, encoding="utf-8", newline="") as source:
                reader = csv.reader(source)
                header = next(reader)
                rows = list(islice(reader, 64))

    if len(rows) != 64:
        raise ValueError("datasets/tox21.csv must contain at least 64 data rows.")

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", encoding="utf-8", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(header)
        writer.writerows(rows)

    print("Created {} with 64 rows.".format(args.output))


if __name__ == "__main__":
    main()
