from django.contrib.gis.db import models


class Tree(models.Model):
    """A tree from Amsterdam's tree register, loaded by the import_trees command."""

    register_id = models.BigIntegerField(unique=True)
    location = models.PointField(srid=4326)
    # Metres. The register only has height classes, so this is a random value within the class.
    height = models.FloatField()

    def __str__(self):
        return f"Tree {self.register_id}"
