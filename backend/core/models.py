from django.contrib.gis.db import models

from .species import TreeForm, TreeKind


class Tree(models.Model):
    """A tree from Amsterdam's tree register, loaded by the import_trees command."""

    register_id = models.BigIntegerField(unique=True)
    location = models.PointField(srid=4326)
    # Metres. The register only has height classes, so this is a random value within the class.
    height = models.FloatField()
    # Scientific name, such as "Tilia americana"; empty when the register does not know it.
    species = models.CharField(max_length=200, blank=True, default="")
    # Colours and shape on the map, worked out from the species during the import.
    kind = models.PositiveSmallIntegerField(choices=TreeKind, default=TreeKind.OTHER)
    form = models.PositiveSmallIntegerField(choices=TreeForm, default=TreeForm.ROUND)

    def __str__(self):
        return f"Tree {self.register_id}"
